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
import { CONTENT, CONTENT_KEYS } from "../src/config/content";
import ApartmentsModel from "../src/models/apartments.model";
import BookingRulesModel from "../src/models/bookingRules.model";
import GuestsModel from "../src/models/guests.model";
import PolicyVersionsModel from "../src/models/policyVersions.model";
import StaffModel from "../src/models/staff.model";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
const tokens: Record<string, string> = {};

const call =
  (method: "get" | "post" | "put" | "patch" | "delete") =>
  (as: string, path: string, body?: object, locale = "en") => {
    const req = request(app)
      [method](`/api${path}`)
      .set("Authorization", `Bearer ${tokens[as]}`)
      .set("X-Locale", locale);
    return body ? req.send(body) : req;
  };
const get = call("get");
const post = call("post");
const put = call("put");
const patch = call("patch");
const del = call("delete");

const appContent = async (locale = "en") =>
  (await get("editor", "/content", undefined, locale)).body;
const page = async (key: string, as = "editor") =>
  (await get(as, `/content/manage/${key}`)).body;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

afterEach(() => {
  vi.useRealTimers();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  for (const [name, role] of [
    ["admin", "system_admin"],
    ["editor", "content_manager"],
    ["accountant", "accountant"],
  ] as const) {
    const staff = await StaffModel.create({
      name,
      email: `${name}@example.com`,
      role,
      status: "active",
      passwordHash: "x",
    });
    tokens[name] = (await startSession("staff", staff._id, 864000)).accessToken;
  }
  const guest = await GuestsModel.create({ email: "g@example.com" });
  tokens.guest = (await startSession("guest", guest._id, 864000)).accessToken;
});

describe("App content", () => {
  it("starts with valid original content", () => {
    for (const key of CONTENT_KEYS) {
      expect(CONTENT[key].schema.safeParse(CONTENT[key].original).error).toBe(
        undefined,
      );
    }
  });

  it("gives the app everything in its language, without signing in", async () => {
    const { status, body } = await request(app)
      .get("/api/content")
      .set("X-Locale", "ar");
    expect(status).toBe(200);
    expect(body.welcome[0].title).toBe("احجز شقتك في دقائق");
    expect(body.settings.contact.address).toBe("كلوف مول، القاهرة الجديدة");
    expect(body.whatsappMessage).toContain("رويال رينت");
    expect(body.messaging).toBe(undefined);
    // Without a text yet, so guests don't see an empty page.
    expect(body.policies.items.map((i: { key: string }) => i.key)).not.toContain(
      "privacy",
    );
  });

  it("keeps a draft away from the app until it is published", async () => {
    const { content } = await page("home");
    // Moved to the top and renamed.
    const banner = { ...content[3], title: { ar: "سيارات", en: "Cars" } };
    const next = [banner, ...content.filter((_: object, i: number) => i !== 3)];
    const saved = await put("editor", "/content/manage/home", next);
    expect(saved.body).toMatchObject({ hasDraft: true, draftBy: "editor" });
    expect((await appContent()).home[0].key).toBe("upcoming_stay");

    await post("editor", "/content/manage/home/publish");
    expect((await appContent()).home[0]).toMatchObject({
      key: "cars_banner",
      title: "Cars",
    });
    expect(await page("home")).toMatchObject({ hasDraft: false });
    const again = await post("editor", "/content/manage/home/publish");
    expect(again.status).toBe(409);

    await put("editor", "/content/manage/home", content);
    const dropped = await del("editor", "/content/manage/home/draft");
    expect(dropped.body.content[0].key).toBe("cars_banner");
    const original = await get("editor", "/content/manage/home/original");
    expect(original.body[0].key).toBe("upcoming_stay");
  });

  it("shows a section only between its dates", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const now = Date.now();
    const { content } = await page("home");
    content[3].showFrom = new Date(now + 60_000).toISOString();
    content[3].showUntil = new Date(now + 120_000).toISOString();
    content[0].visible = false;
    await put("editor", "/content/manage/home", content);
    await post("editor", "/content/manage/home/publish");
    const keys = async () =>
      (await appContent()).home.map((item: { key: string }) => item.key);
    expect(await keys()).toHaveLength(4);
    vi.setSystemTime(now + 90_000);
    expect(await keys()).toContain("cars_banner");
    vi.setSystemTime(now + 120_000);
    expect(await keys()).not.toContain("cars_banner");
  });

  it("refuses wrong content", async () => {
    const { content } = await page("home");
    const send = (body: object) => put("editor", "/content/manage/home", body);
    expect((await send(content.slice(1))).status).toBe(400);
    expect((await send([...content.slice(1), content[1]])).status).toBe(400);
    const identity = (await page("identity")).content;
    identity.colours.primary = "red";
    const colour = await put("editor", "/content/manage/identity", identity);
    expect(colour.body.errors[0].field).toBe("colours.primary");
    expect((await get("editor", "/content/manage/nothing")).status).toBe(404);
    expect((await get("accountant", "/content/manage/home")).status).toBe(403);
  });

  it("keeps photos while they are used and deletes them after", async () => {
    const photo = await sharp({
      create: { width: 8, height: 8, channels: 3, background: "white" },
    })
      .png()
      .toBuffer();
    const upload = async () =>
      (
        await request(app)
          .post("/api/images")
          .set("Authorization", `Bearer ${tokens.editor}`)
          .attach("image", photo, "a.png")
      ).body.imageId as string;
    const exists = async (id: string) =>
      (await request(app).get(`/api/images/${id}`)).status === 200;
    const [first, second] = [await upload(), await upload()];
    const { content } = await page("welcome");
    const use = async (imageId: string) => {
      content[0].imageId = imageId;
      return put("editor", "/content/manage/welcome", content);
    };
    expect((await use(String(new mongoose.Types.ObjectId()))).status).toBe(400);
    await use(first);
    await post("editor", "/content/manage/welcome/publish");
    expect((await appContent()).welcome[0].image).toContain(first);
    await use(second);
    // The app still shows the first one.
    expect(await exists(first)).toBe(true);
    await post("editor", "/content/manage/welcome/publish");
    expect(await exists(first)).toBe(false);
    expect(await exists(second)).toBe(true);
  });
});

describe("Rules in texts", () => {
  it("follows Times and rules", async () => {
    const policy = async (locale: string) =>
      (await appContent(locale)).policies.items[3].body;
    expect(await policy("en")).toContain("up to 48 hours");
    await BookingRulesModel.create({ freeCancelHours: 72, checkInTime: "15:00" });
    expect(await policy("en")).toContain("up to 72 hours");
    expect(await policy("ar")).toContain("٧٢");
    const values = await get("editor", "/content/rule-values");
    expect(values.body[0]).toMatchObject({ token: "checkInTime", en: "3:00 pm" });

    const { content } = await page("faq");
    content[0].answer.en = "Until {freeCancelHour} hours";
    const typo = await put("editor", "/content/manage/faq", content);
    expect(typo.status).toBe(400);
  });
});

describe("Policies", () => {
  it("asks guests to accept again only after a real change", async () => {
    const accept = (version: number) =>
      post("guest", "/guests/me/accept-policies", { version });
    expect((await get("guest", "/guests/me")).body.policiesVersion).toBe(0);
    expect((await accept(1)).body.policiesVersion).toBe(1);

    const publish = async (change: (content: any) => void) => {
      const { content } = await page("policies");
      change(content);
      await put("editor", "/content/manage/policies", content);
      await post("editor", "/content/manage/policies/publish");
      return (await appContent()).policies;
    };
    expect((await publish(() => {})).version).toBe(1);
    const changed = await publish((content) => {
      content.items[5].body = { ar: "نص", en: "We keep your data safe" };
    });
    expect(changed.version).toBe(2);
    expect(changed.items[5].updatedAt).toEqual(expect.any(String));
    expect(changed.items[0].updatedAt).toBe(null);
    expect((await accept(1)).status).toBe(409);
    expect((await accept(2)).status).toBe(200);

    const quiet = await publish((content) => {
      content.askToAcceptAgain = false;
      content.items[0].body.en = "Shorter";
    });
    expect(quiet.version).toBe(2);
    expect(await PolicyVersionsModel.countDocuments()).toBe(3);
  });
});

describe("App settings", () => {
  it("belongs to the admin and is live at once", async () => {
    expect((await get("editor", "/content/manage/settings")).status).toBe(403);
    const { content } = await page("settings", "admin");
    content.contact.phone = "01000000000";
    await put("admin", "/content/manage/settings", content);
    expect((await appContent()).settings.contact.phone).toBe("01000000000");

    const send = (change: (next: any) => void) => {
      const next = structuredClone(content);
      change(next);
      return put("admin", "/content/manage/settings", next);
    };
    const refused = [
      await send((next) => (next.languages = { ar: false, en: false })),
      await send((next) => (next.signIn.emailCode = false)),
      await send((next) => (next.signIn.google = true)),
      await send((next) => (next.version.ios = "1")),
    ];
    expect(refused.map(({ status }) => status)).toEqual([400, 400, 400, 400]);
  });

  it("stops new bookings in maintenance mode", async () => {
    const { content } = await page("settings", "admin");
    content.maintenance.on = true;
    await put("admin", "/content/manage/settings", content);
    for (const path of ["/bookings", "/car-bookings"]) {
      const res = await post("guest", path, {}, "ar");
      expect(res.status).toBe(503);
      expect(res.body.message).toContain("للصيانة");
    }
    expect((await get("guest", "/bookings")).status).toBe(200);
  });

  it("uses the default order of search results", async () => {
    await ApartmentsModel.create(
      [3000, 1000, 2000].map((price, sortOrder) => ({
        longitude: 31,
        latitude: 30,
        area: 100,
        guestCapacity: 4,
        baths: 1,
        bedrooms: 2,
        price,
        sortOrder,
        details: [{ lang: "en", title: "A", address: "A" }],
      })),
    );
    const prices = async () =>
      JSON.stringify((await get("guest", "/apartments")).body).match(
        /"price":\d+/g,
      );
    expect((await prices())![0]).toBe('"price":3000');
    const { content } = await page("search");
    content.defaultOrder = "price_asc";
    await put("editor", "/content/manage/search", content);
    await post("editor", "/content/manage/search/publish");
    expect((await prices())![0]).toBe('"price":1000');
  });
});

describe("App texts", () => {
  const list = [
    {
      key: "booking.book",
      section: "booking",
      name: "Book button",
      place: "Apartment page",
      ar: "احجز الآن",
      en: "Book now",
    },
    {
      key: "booking.badge",
      section: "booking",
      name: "Cancellation badge",
      ar: "إلغاء مجاني قبل {freeCancelHours} ساعة",
      en: "Free cancellation up to {freeCancelHours} hours before",
    },
    {
      key: "home.greeting",
      section: "home",
      name: "Greeting",
      en: "Good evening, {name}",
    },
  ];
  const load = () => post("admin", "/content/texts/import", { texts: list });
  const manage = async (query = "") =>
    (await get("editor", `/content/texts/manage?${query}`)).body;
  const texts = async (locale = "en") =>
    (await get("guest", "/content/texts", undefined, locale)).body;

  it("fills in rules and falls back to the other language", async () => {
    expect((await post("editor", "/content/texts/import", {})).status).toBe(403);
    expect((await load()).body).toEqual({ added: 3, updated: 0 });
    expect(await texts("ar")).toEqual({
      "booking.book": "احجز الآن",
      "booking.badge": "إلغاء مجاني قبل ٤٨ ساعة",
      "home.greeting": "Good evening, {name}",
    });
    const all = await manage();
    expect(all.texts.map((t: { status: string }) => t.status)).toEqual([
      "published",
      "linked",
      "published",
    ]);
    expect(all.sections).toContainEqual({ key: "booking", count: 2 });
    expect((await manage("tab=untranslated")).texts).toMatchObject([
      { key: "home.greeting" },
    ]);
  });

  it("edits, publishes and restores", async () => {
    await load();
    const edit = (key: string, body: object) =>
      patch("editor", `/content/texts/manage/${key}`, body);
    const edited = await edit("booking.book", { en: "Reserve" });
    expect(edited.body.status).toBe("edited");
    expect((await texts())["booking.book"]).toBe("Book now");
    expect((await edit("home.greeting", { en: "Hi {nam}" })).status).toBe(400);
    expect((await edit("home.greeting", { ar: "مساء الخير" })).status).toBe(400);
    expect((await manage("tab=edited")).total).toBe(1);

    const published = await post("editor", "/content/texts/publish");
    expect(published.body).toEqual({ published: 1 });
    expect((await texts())["booking.book"]).toBe("Reserve");

    // A new version of the app keeps what staff wrote.
    list[2].en = "Hello, {name}";
    expect((await load()).body).toEqual({ added: 0, updated: 3 });
    expect(await texts()).toMatchObject({
      "booking.book": "Reserve",
      "home.greeting": "Hello, {name}",
    });

    await post("editor", "/content/texts/restore", { keys: ["booking.book"] });
    await post("editor", "/content/texts/publish");
    expect((await texts())["booking.book"]).toBe("Book now");
  });
});
