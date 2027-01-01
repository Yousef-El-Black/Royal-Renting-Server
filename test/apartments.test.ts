import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import sharp from "sharp";
import request from "supertest";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import app from "../src/app";
import AmenitiesModel from "../src/models/amenities.model";
import ApartmentsModel from "../src/models/apartments.model";
import AreasModel from "../src/models/areas.model";
import StaffModel from "../src/models/staff.model";
import { addDays, priceStay, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let token: string;
const api = request(app);
const auth = () => ({ Authorization: `Bearer ${token}` });
const MISSING_ID = "0123456789abcdef01234567";

const base = {
  longitude: 31.43219,
  latitude: 30.01871,
  area: 140,
  guestCapacity: 4,
  baths: 2,
  bedrooms: 2,
  price: 3900,
  details: { title: "Olive Suite", address: "Building 31, First District" },
};

const create = async (extra: object = {}) => {
  const res = await api
    .post("/api/apartments")
    .set(auth())
    .send({ ...base, ...extra });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.apartment;
};
const titles = (list: { title: string }[]) => list.map((item) => item.title);
const named = (title: string) => ({ details: { title, address: "Private" } });

const uploadPhoto = async () => {
  const file = await sharp({
    create: { width: 60, height: 40, channels: 3, background: "#d6c7a1" },
  })
    .jpeg()
    .toBuffer();
  const res = await api
    .post("/api/images")
    .set(auth())
    .attach("image", file, "photo.jpg");
  expect(res.status).toBe(201);
  return res.body as { imageId: string; url: string };
};
const imagePath = (id: string) => `/api/images/${id}`;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  const staff = await StaffModel.create({
    name: "Mai",
    email: "content@example.com",
    role: "content_manager",
    status: "active",
  });
  token = (await startSession("staff", staff._id, 600)).accessToken;
});

afterEach(() => vi.restoreAllMocks());

describe("Apartments", () => {
  it("creates an apartment and stores the trimmed locale", async () => {
    const res = await api
      .post("/api/apartments")
      .set(auth())
      .set("X-Locale", "  ar  ")
      .send({ ...base, details: { ...base.details, lang: "en" } });
    expect(res.status).toBe(201);
    expect(res.body.message).toBe("Apartment created successfully");
    expect(res.body.apartment.details).toMatchObject([{ lang: "ar" }]);
  });

  it("explains which fields are wrong", async () => {
    const res = await api
      .post("/api/apartments")
      .set(auth())
      .send({ ...base, price: -5, bedrooms: "two" });
    expect(res.status).toBe(400);
    expect(res.body.errors.map((e: { field: string }) => e.field)).toEqual(
      expect.arrayContaining(["price", "bedrooms"]),
    );
  });

  it("never shows guests the address, exact position or Wi-Fi", async () => {
    const { _id } = await create({
      checkInGuide: { wifiName: "RoyalRent_31", wifiPassword: "rr31guest" },
    });
    for (const path of ["", "/page", "/filter", "/search", `/${_id}`]) {
      const res = await api.get(`/api/apartments${path}`);
      expect(res.status).toBe(200);
      const text = JSON.stringify(res.body);
      expect(text).toContain("Olive Suite");
      expect(text).not.toMatch(/Building 31|rr31guest|RoyalRent_31|31\.43219/);
    }
    const staff = await api.get(`/api/apartments/manage/${_id}`).set(auth());
    expect(staff.body).toMatchObject({
      latitude: 30.01871,
      details: [{ address: "Building 31, First District" }],
      checkInGuide: { wifiPassword: "rr31guest" },
    });
    expect((await api.get(`/api/apartments/manage/${_id}`)).status).toBe(401);
  });

  it("edits one language without losing the other", async () => {
    const { _id } = await create({
      details: [
        { lang: "en", title: "Olive Suite", address: "Building 31" },
        { lang: "ar", title: "جناح أوليف" },
      ],
    });
    const res = await api
      .put(`/api/apartments/${_id}`)
      .set(auth())
      .set("X-Locale", "ar")
      .send({ price: 4100, details: { about: "شقة فندقية" } });
    expect(res.status).toBe(200);

    const ar = await api.get(`/api/apartments/${_id}`).set("X-Locale", "ar");
    expect(ar.body).toMatchObject({
      title: "جناح أوليف",
      about: "شقة فندقية",
      price: 4100,
    });
    const en = await api.get(`/api/apartments/${_id}`);
    expect(en.body.title).toBe("Olive Suite");
  });

  it("changes only the check-in guide fields that were sent", async () => {
    const { _id } = await create({ checkInGuide: { wifiName: "RR" } });
    const res = await api
      .put(`/api/apartments/${_id}`)
      .set(auth())
      .send({ checkInGuide: { wifiPassword: "secret" } });
    expect(res.body.apartment.checkInGuide).toMatchObject({
      wifiName: "RR",
      wifiPassword: "secret",
    });
  });

  it("keeps a draft away from guests until it is published", async () => {
    const { _id } = await create({ checkInGuide: { wifiName: "Olive" } });
    const path = `/api/apartments/${_id}`;
    const manage = async () =>
      (await api.get(`/api/apartments/manage/${_id}`).set(auth())).body;
    expect((await manage()).draft).toBeNull();

    // The dashboard sends the whole form, also what didn't change.
    const form = {
      ...base,
      details: [{ lang: "en", ...base.details, title: "Olive Garden" }],
      weekendPrice: null,
      visible: true,
      checkInGuide: { enabled: true, wifiName: "Olive", checkInTime: null },
    };
    const saved = await api.put(`${path}/draft`).set(auth()).send(form);
    expect(saved.body.draft).toMatchObject({ savedBy: "Mai" });
    expect((await api.get(path)).body.title).toBe("Olive Suite");
    expect(JSON.stringify((await api.get(path)).body)).not.toContain("Garden");
    const { draft, details } = await manage();
    expect(details[0].title).toBe("Olive Suite");
    expect(draft.apartment.details[0]).toMatchObject({
      title: "Olive Garden",
      address: base.details.address,
    });

    // Hidden from the list after the draft was saved.
    await api.put(path).set(auth()).send({ visible: false }).expect(200);
    const published = await api.post(`${path}/draft/publish`).set(auth());
    expect(published.body.apartment).toMatchObject({
      visible: false,
      draft: null,
      details: [{ title: "Olive Garden" }],
    });
    expect((await api.post(`${path}/draft/publish`).set(auth())).status).toBe(
      404,
    );
  });

  it("keeps no draft when nothing differs, and discards one", async () => {
    const { _id } = await create();
    const path = `/api/apartments/${_id}/draft`;
    const same = await api
      .put(path)
      .set(auth())
      .send({ price: base.price, seasonalPrices: [], weekendPrice: null });
    expect(same.body.draft).toBeNull();
    await api.put(path).set(auth()).send({ price: 5000 }).expect(200);
    await api.delete(path).set(auth()).expect(200);
    const after = await api.get(`/api/apartments/manage/${_id}`).set(auth());
    expect(after.body).toMatchObject({ price: base.price, draft: null });
    expect((await api.put(path).send({ price: 1 })).status).toBe(401);
  });

  it("hides an apartment from guests but not from staff", async () => {
    const { _id } = await create({ visible: false });
    await create(named("Lotus Apartment"));
    expect((await api.get(`/api/apartments/${_id}`)).status).toBe(404);
    expect((await api.get("/api/apartments")).body).toHaveLength(1);
    const manage = await api
      .get("/api/apartments/manage?status=hidden")
      .set(auth());
    expect(manage.body).toMatchObject({
      counts: { all: 2, live: 1, hidden: 1 },
      total: 1,
    });
  });

  it("still shows apartments saved before the new fields existed", async () => {
    await ApartmentsModel.collection.insertOne({
      ...base,
      details: [{ lang: "en", title: "Old", address: "x", amenities: ["Wi-Fi"] }],
    });
    const res = await api.get("/api/apartments/search");
    expect(res.body.apartments).toMatchObject([
      { title: "Old", location: null, photos: [], minStay: 1 },
    ]);
  });

  it("paginates with 10 items per page", async () => {
    for (let i = 1; i <= 12; i += 1) await create(named(`Apartment ${i}`));
    const second = await api.get("/api/apartments/page?page=2");
    expect(titles(second.body)).toEqual(["Apartment 11", "Apartment 12"]);
    expect((await api.get("/api/apartments/page?page=x")).body).toHaveLength(10);
    const search = await api.get("/api/apartments/search?page=2&limit=5");
    expect(search.body).toMatchObject({ total: 12, page: 2, pages: 3 });
    expect(search.body.apartments).toHaveLength(5);
  });

  it("returns 404 for missing and invalid ids", async () => {
    for (const id of [MISSING_ID, "missing"]) {
      const path = `/api/apartments/${id}`;
      expect((await api.get(path)).status).toBe(404);
      expect((await api.delete(path).set(auth())).status).toBe(404);
      expect((await api.put(path).set(auth()).send({})).status).toBe(404);
    }
  });

  it("deletes an apartment", async () => {
    const { _id } = await create();
    const res = await api.delete(`/api/apartments/${_id}`).set(auth());
    expect(res.body).toEqual({ message: "Apartment deleted successfully" });
    expect(await ApartmentsModel.countDocuments()).toBe(0);
  });

  it("returns 500 without details when the database fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(ApartmentsModel, "find").mockImplementation(() => {
      throw new Error("database unavailable");
    });
    const res = await api.get("/api/apartments");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Something went wrong" });
  });
});

describe("Search", () => {
  it("filters by every field in the app's filter sheet", async () => {
    const name = (en: string) => ({ ar: `${en} ع`, en });
    const zayed = await AreasModel.create({
      name: name("Sheikh Zayed"),
      city: name("Giza"),
    });
    const [wifi, pool] = await AmenitiesModel.create([
      { name: name("Fast Wi-Fi") },
      { name: name("Pool") },
    ]);
    await create({
      ...named("Lotus"),
      areaId: zayed.id,
      amenityIds: [wifi.id, pool.id],
      bedrooms: 5,
      price: 4600,
      guestCapacity: 8,
    });
    await create({ amenityIds: [wifi.id] });

    const search = async (query: string) =>
      titles((await api.get(`/api/apartments/search?${query}`)).body.apartments);
    expect(await search("minPrice=4000&maxPrice=5000")).toEqual(["Lotus"]);
    expect(await search("minPrice=&maxPrice=4000")).toEqual(["Olive Suite"]);
    expect(await search("bedrooms=4")).toEqual(["Lotus"]);
    expect(await search("bedrooms=2")).toEqual(["Olive Suite"]);
    expect(await search("guests=6")).toEqual(["Lotus"]);
    expect(await search(`areaId=${zayed.id}`)).toEqual(["Lotus"]);
    expect(await search(`amenities=${wifi.id},${pool.id}`)).toEqual(["Lotus"]);
    expect(await search("q=giza")).toEqual(["Lotus"]);
    expect(await search("q=olive")).toEqual(["Olive Suite"]);
    expect(await search("q=.*")).toEqual([]);
    expect(
      titles((await api.get("/api/apartments/filter?minPrice=4000")).body),
    ).toEqual(["Lotus"]);

    const bad = await api.get("/api/apartments/search?minPrice=abc");
    expect(bad.status).toBe(400);
  });

  it("sorts by staff order, price and distance", async () => {
    const near = await create({ ...named("Near"), price: 5000, latitude: 30.1 });
    const far = await create({ ...named("Far"), price: 2000, latitude: 31 });
    const mid = await create({ ...named("Mid"), price: 3000, latitude: 30.5 });
    const search = async (query: string) =>
      titles((await api.get(`/api/apartments/search?${query}`)).body.apartments);

    expect(await search("")).toEqual(["Near", "Far", "Mid"]);
    await api
      .put("/api/apartments/order")
      .set(auth())
      .send({ ids: [mid._id, near._id, far._id] })
      .expect(200);
    expect(await search("")).toEqual(["Mid", "Near", "Far"]);
    expect(await search("sort=price_asc")).toEqual(["Far", "Mid", "Near"]);
    const nearest = "sort=nearest&lat=30.09&lng=31.43";
    expect(await search(nearest)).toEqual(["Near", "Mid", "Far"]);
    expect(await search(`${nearest}&limit=1&page=2`)).toEqual(["Mid"]);
    const missing = await api.get("/api/apartments/search?sort=nearest");
    expect(missing.status).toBe(400);
  });
});

describe("Prices", () => {
  const rules = {
    price: 3900,
    weekendPrice: 4500,
    weekendNights: [5, 6],
    seasonalPrices: [
      { from: "2026-12-30", to: "2027-01-02", price: 5500, weekendPrice: null },
    ],
  };

  it("matches the design's example of 3 nights before the weekend", () => {
    expect(
      priceStay({ ...rules, weekendPrice: null }, "2026-12-24", "2026-12-27")
        .total,
    ).toBe(11700);
  });

  it("mixes normal, weekend and seasonal nights", () => {
    // Thursday, Friday, Saturday, Sunday.
    const week = priceStay(rules, "2026-12-24", "2026-12-28");
    expect(week.nights.map((n) => n.price)).toEqual([3900, 4500, 4500, 3900]);
    // The season covers its first and last night, including the weekend.
    const season = priceStay(rules, "2026-12-29", "2027-01-04");
    expect(season.nights.map((n) => n.price)).toEqual([
      3900, 5500, 5500, 5500, 5500, 3900,
    ]);
  });

  it("quotes a stay and refuses the ones the rules don't allow", async () => {
    const { _id } = await create({ minStay: 2 });
    const start = addDays(todayInCairo(), 10);
    const quote = (from: string, nights: number, guests = 2) =>
      api.get(
        `/api/apartments/${_id}/quote?checkIn=${from}&checkOut=${addDays(from, nights)}&guests=${guests}`,
      );
    const ok = await quote(start, 3);
    expect(ok.status).toBe(200);
    expect(ok.body).toMatchObject({ nightCount: 3, total: 11700 });
    expect((await quote(start, 1)).body).toMatchObject({ minStay: 2 });
    expect((await quote(start, 0)).status).toBe(400);
    expect((await quote(start, 91)).status).toBe(400);
    expect((await quote(start, 3, 5)).body).toMatchObject({ guestCapacity: 4 });
    expect((await quote(addDays(todayInCairo(), -1), 3)).status).toBe(400);
    expect((await quote("2026-02-30", 3)).status).toBe(400);
    await api
      .put(`/api/apartments/${_id}`)
      .set(auth())
      .send({ bookingsPaused: true });
    expect((await quote(start, 3)).status).toBe(409);
  });

  it("refuses seasons that overlap", async () => {
    const season = (name: string, from: string, to: string) => ({
      name,
      from,
      to,
      price: 5000,
    });
    const res = await api
      .post("/api/apartments")
      .set(auth())
      .send({
        ...base,
        seasonalPrices: [
          season("Summer", "2027-07-01", "2027-08-31"),
          season("Eid", "2027-08-31", "2027-09-02"),
        ],
      });
    expect(res.status).toBe(400);
  });
});

describe("Photos", () => {
  it("uploads, orders and cleans up photos", async () => {
    const [first, second] = [await uploadPhoto(), await uploadPhoto()];
    const image = await api.get(imagePath(first.imageId));
    expect(image.headers["content-type"]).toBe("image/webp");
    expect(image.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect((await sharp(image.body).metadata()).width).toBe(60);

    const { _id } = await create({
      photos: [
        { imageId: first.imageId, room: "kitchen" },
        { imageId: second.imageId, caption: { en: "Main living room" } },
      ],
    });
    await api
      .put(`/api/apartments/${_id}`)
      .set(auth())
      .send({ photos: [{ imageId: second.imageId, room: "living_room" }] })
      .expect(200);
    const guest = await api.get(`/api/apartments/${_id}`);
    expect(guest.body.photos).toMatchObject([
      { url: expect.stringContaining(imagePath(second.imageId)) },
    ]);
    expect((await api.get(imagePath(first.imageId))).status).toBe(404);

    await api.delete(`/api/apartments/${_id}`).set(auth());
    expect((await api.get(imagePath(second.imageId))).status).toBe(404);
  });

  it("keeps the photos of a draft until it is published or discarded", async () => {
    const [live, added] = [await uploadPhoto(), await uploadPhoto()];
    const { _id } = await create({ photos: [{ imageId: live.imageId }] });
    const draft = `/api/apartments/${_id}/draft`;
    const photos = [{ imageId: added.imageId }];
    const status = async (id: string) => (await api.get(imagePath(id))).status;

    await api.put(draft).set(auth()).send({ photos }).expect(200);
    expect(await status(live.imageId)).toBe(200);
    await api.put(draft).set(auth()).send({ photos }).expect(200);
    expect(await status(added.imageId)).toBe(200);
    await api.post(`${draft}/publish`).set(auth()).expect(200);
    expect(await status(live.imageId)).toBe(404);
    expect(await status(added.imageId)).toBe(200);

    const unused = await uploadPhoto();
    await api
      .put(draft)
      .set(auth())
      .send({ photos: [{ imageId: unused.imageId }] });
    await api.delete(draft).set(auth()).expect(200);
    expect(await status(unused.imageId)).toBe(404);
    expect(await status(added.imageId)).toBe(200);
  });

  it("refuses files that aren't photos, large files and unknown photos", async () => {
    const send = (file: Buffer) =>
      api.post("/api/images").set(auth()).attach("image", file, "photo.jpg");
    expect((await send(Buffer.from("not a photo"))).status).toBe(400);
    expect((await send(Buffer.alloc(10 * 1024 * 1024 + 1))).status).toBe(413);
    expect((await api.post("/api/images").set(auth())).status).toBe(400);
    expect((await api.post("/api/images")).status).toBe(401);
    const res = await api
      .post("/api/apartments")
      .set(auth())
      .send({ ...base, photos: [{ imageId: MISSING_ID }] });
    expect(res.status).toBe(400);
  });
});

describe("Areas and amenities", () => {
  it("lets staff manage what guests choose from", async () => {
    const area = await api
      .post("/api/areas")
      .set(auth())
      .send({
        name: { ar: "التجمع الخامس", en: "Fifth Settlement" },
        city: { ar: "القاهرة الجديدة", en: "New Cairo" },
      });
    expect(area.status).toBe(201);
    const pool = await api
      .post("/api/amenities")
      .set(auth())
      .send({ name: { ar: "مسبح", en: "Pool" }, icon: "pool" });
    const { _id } = await create({
      areaId: area.body._id,
      amenityIds: [pool.body._id],
    });

    const areas = await api.get("/api/areas").set("X-Locale", "ar");
    expect(areas.body).toMatchObject([
      { name: "التجمع الخامس", apartmentCount: 1 },
    ]);
    const apartment = await api.get(`/api/apartments/${_id}`);
    expect(apartment.body).toMatchObject({
      location: { name: "Fifth Settlement", city: "New Cairo" },
      amenities: [{ name: "Pool", icon: "pool" }],
    });

    const areaPath = `/api/areas/${area.body._id}`;
    expect((await api.delete(areaPath).set(auth())).status).toBe(409);
    await api.put(areaPath).set(auth()).send({ visible: false }).expect(200);
    expect((await api.get("/api/areas")).body).toEqual([]);
    expect((await api.get("/api/areas/manage").set(auth())).body).toHaveLength(1);

    await api
      .delete(`/api/amenities/${pool.body._id}`)
      .set(auth())
      .expect(200);
    expect((await ApartmentsModel.findById(_id))!.amenityIds).toHaveLength(0);
    expect((await api.post("/api/areas").send({})).status).toBe(401);
  });
});

describe("Onboarding", () => {
  it("returns every visible screen of a language in order", async () => {
    for (const title of ["Second", "First", "Off"]) {
      await api
        .post("/api/preferences/onboarding")
        .set(auth())
        .set("X-Locale", "en")
        .send({ title });
    }
    const all = await api.get("/api/preferences/onboarding");
    const update = (index: number, body: object) =>
      api
        .put(`/api/preferences/onboarding/${all.body[index]._id}`)
        .set(auth())
        .send(body);
    expect((await update(0, { sortOrder: 1 })).body.title).toBe("Second");
    await update(2, { visible: false });

    const screens = await api.get("/api/preferences/onboarding?lang=en");
    expect(titles(screens.body)).toEqual(["First", "Second"]);
    expect((await api.get("/api/preferences/onboarding")).body).toHaveLength(3);
    const bad = await api.put("/api/preferences/onboarding/x").set(auth());
    expect(bad.status).toBe(404);
  });
});
