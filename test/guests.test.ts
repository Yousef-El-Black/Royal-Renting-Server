import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import sharp from "sharp";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import ApartmentsModel from "../src/models/apartments.model";
import BookingsModel from "../src/models/bookings.model";
import GuestsModel from "../src/models/guests.model";
import IdDocumentsModel from "../src/models/idDocuments.model";
import ReviewsModel from "../src/models/reviews.model";
import StaffModel from "../src/models/staff.model";
import { addDays, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let apartmentId: string;
let photo: Buffer;
const ids: Record<string, string> = {};
const tokens: Record<string, string> = {};
const today = todayInCairo();
const D = (days: number) => addDays(today, days);

const call =
  (method: "get" | "post" | "put" | "patch" | "delete") =>
  (as: string, path: string, body?: object) => {
    const req = request(app)
      [method](`/api${path}`)
      .set("Authorization", `Bearer ${tokens[as]}`);
    return body ? req.send(body) : req;
  };
const get = call("get");
const post = call("post");
const put = call("put");
const patch = call("patch");
const del = call("delete");

let nextNumber = 1;
const stay = async (from: number, to: number, as = "ahmed", extra = {}) =>
  (
    await BookingsModel.create({
      number: `RR-${nextNumber++}`,
      source: "app",
      guestId: ids[as],
      guestName: as,
      apartmentId,
      apartmentTitle: { ar: "جناح أوليف", en: "Olive Suite" },
      checkIn: D(from),
      checkOut: D(to),
      checkInTime: "14:00",
      checkOutTime: "12:00",
      adults: 2,
      nights: Array.from({ length: to - from }, (_, i) => ({
        date: D(from + i),
        price: 1000,
      })),
      serviceFee: 0,
      total: (to - from) * 1000,
      amountPaid: (to - from) * 1000,
      status: "confirmed",
      ...extra,
    })
  ).id as string;
const rate = async (rating: number, as = "ahmed", extra = {}) => {
  const id = await stay(-5, -3, as);
  return post(as, `/bookings/${id}/review`, { rating, ...extra });
};
const publish = (id: unknown) =>
  patch("content", `/reviews/manage/${id}`, { status: "published" });
const uploadId = (as = "ahmed", type = "passport") =>
  post(as, "/guests/me/id").field("type", type).attach("front", photo, "a.png");

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  photo = await sharp({
    create: { width: 40, height: 30, channels: 3, background: "#ddd" },
  })
    .png()
    .toBuffer();
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongo?.stop();
});

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  for (const name of ["ahmed", "mona"]) {
    const guest = await GuestsModel.create({
      email: `${name}@example.com`,
      fullName: name === "ahmed" ? "Ahmed Hussein" : "Mona Samir",
      phone: "01000000000",
    });
    ids[name] = guest.id;
    tokens[name] = (await startSession("guest", guest._id, 600)).accessToken;
  }
  for (const [name, role] of [
    ["admin", "system_admin"],
    ["manager", "bookings_manager"],
    ["accountant", "accountant"],
    ["content", "content_manager"],
  ]) {
    const staff = await StaffModel.create({
      name,
      email: `${name}@example.com`,
      role,
      status: "active",
    });
    tokens[name] = (await startSession("staff", staff._id, 600)).accessToken;
  }
  apartmentId = (
    await ApartmentsModel.create({
      longitude: 31.4,
      latitude: 30,
      area: 140,
      guestCapacity: 4,
      baths: 2,
      bedrooms: 2,
      price: 1000,
      details: [{ lang: "en", title: "Olive Suite", address: "Building 31" }],
    })
  ).id;
});

describe("Favorites", () => {
  it("saves an apartment once and hides it when it leaves the app", async () => {
    const path = `/favorites/${apartmentId}`;
    await Promise.all([put("ahmed", path), put("ahmed", path)]);
    const mine = await get("ahmed", "/favorites");
    expect(mine.body).toMatchObject([{ title: "Olive Suite" }]);
    expect(JSON.stringify(mine.body)).not.toContain("Building 31");
    expect((await get("mona", "/favorites")).body).toEqual([]);
    await ApartmentsModel.updateOne({}, { visible: false });
    expect((await get("ahmed", "/favorites")).body).toEqual([]);
    expect((await put("mona", path)).status).toBe(404);
    await del("ahmed", path).expect(200);
    await ApartmentsModel.updateOne({}, { visible: true });
    expect((await get("ahmed", "/favorites")).body).toEqual([]);
    expect((await request(app).get("/api/favorites")).status).toBe(401);
  });
});

describe("Reviews", () => {
  it("accepts one review after check-out, and shows it once published", async () => {
    const id = await stay(-5, -3);
    const path = `/bookings/${id}/review`;
    expect((await get("ahmed", `/bookings/${id}`)).body.canReview).toBe(true);
    expect((await post("mona", path, { rating: 5 })).status).toBe(404);
    expect((await post("ahmed", path, { rating: 6 })).status).toBe(400);
    const sent = await post("ahmed", path)
      .field("rating", "5")
      .field("liked", "cleanliness,location")
      .field("text", "Exactly like the photos")
      .attach("photos", photo, "a.png");
    expect(sent.body.status).toBe("pending");
    expect((await post("ahmed", path, { rating: 1 })).status).toBe(409);
    expect((await get("ahmed", `/bookings/${id}`)).body).toMatchObject({
      canReview: false,
      review: { rating: 5, status: "pending" },
    });

    const open = () =>
      request(app).get(`/api/apartments/${apartmentId}/reviews?sort=photos`);
    expect((await open()).body.count).toBe(0);
    const list = await get("content", "/reviews/manage");
    expect(list.body).toMatchObject({ pending: 1, total: 1 });
    await patch("content", `/reviews/manage/${list.body.reviews[0]._id}`, {
      status: "published",
      reply: "Thank you",
    });
    const shown = (await open()).body;
    expect(shown).toMatchObject({
      average: 5,
      count: 1,
      reviews: [{ name: "Ahmed H.", reply: "Thank you" }],
    });
    expect(shown.reviews[0].photos).toHaveLength(1);
    expect(shown.liked[0]).toEqual({ name: "cleanliness", count: 1 });
  });

  it("refuses a review before check-out and from cancelled stays", async () => {
    const now = await stay(-1, 2);
    const cancelled = await stay(-5, -3, "ahmed", { status: "cancelled" });
    for (const id of [now, cancelled]) {
      const res = await post("ahmed", `/bookings/${id}/review`, { rating: 5 });
      expect(res.status).toBe(409);
    }
  });

  it("keeps the apartment's rating equal to its published reviews", async () => {
    for (const rating of [5, 4, 2]) await rate(rating);
    const reviews = await ReviewsModel.find();
    for (const review of reviews) await publish(review.id);
    const rating = async () => {
      const { ratingAverage, ratingCount } = (await ApartmentsModel.findOne())!;
      return [ratingAverage, ratingCount];
    };
    expect(await rating()).toEqual([3.7, 3]);
    await patch("content", `/reviews/manage/${reviews[2].id}`, {
      status: "hidden",
    });
    expect(await rating()).toEqual([4.5, 2]);
    expect((await get("manager", "/reviews/manage")).status).toBe(403);
  });

  it("publishes 4 stars and up at once when that rule is on", async () => {
    await put("admin", "/booking-rules", { autoPublishReviews: true });
    expect((await rate(4)).body.status).toBe("published");
    expect((await rate(3)).body.status).toBe("pending");
  });
});

describe("ID documents", () => {
  it("keeps photos encrypted and shows them only to reviewers", async () => {
    expect((await uploadId("ahmed", "national_id")).status).toBe(400);
    const sent = await uploadId("ahmed", "national_id").attach(
      "back",
      photo,
      "b.png",
    );
    expect(sent.body.status).toBe("pending");
    const saved = (await IdDocumentsModel.findOne().select("+front"))!;
    expect(saved.front.includes(Buffer.from("WEBP"))).toBe(false);

    const [document] = (await get("manager", "/id-documents")).body.documents;
    expect(document).toMatchObject({ guestName: "Ahmed Hussein" });
    const path = `/id-documents/${document._id}/photos/front`;
    const image = await get("manager", path);
    expect(image.headers["cache-control"]).toBe("no-store");
    expect((await sharp(image.body).metadata()).format).toBe("webp");
    expect((await get("content", path)).status).toBe(403);
    expect((await get("ahmed", path)).status).toBe(403);
  });

  it("asks again after a rejection, and stops after it is accepted", async () => {
    await uploadId();
    const first = (await get("manager", "/id-documents")).body.documents[0];
    const path = `/id-documents/${first._id}`;
    const declined = await post("manager", `${path}/decline`, {
      uploadedAt: first.uploadedAt,
      reason: "Photo is not clear",
    });
    expect(declined.status).toBe(200);
    expect((await get("ahmed", "/guests/me/id")).body).toMatchObject({
      status: "declined",
      declineReason: "Photo is not clear",
    });
    await uploadId();
    // A decision on the old photos doesn't apply to the new ones.
    const old = { uploadedAt: first.uploadedAt };
    expect((await post("manager", `${path}/accept`, old)).status).toBe(409);
    const second = (await get("manager", "/id-documents")).body.documents[0];
    const accepted = await post("manager", `${path}/accept`, {
      uploadedAt: second.uploadedAt,
    });
    expect(accepted.body.status).toBe("accepted");
    expect((await uploadId()).status).toBe(409);
    expect(await IdDocumentsModel.countDocuments()).toBe(1);
  });

  it("opens the check-in guide only after the ID is accepted", async () => {
    const id = await stay(-1, 2);
    const guide = () => get("ahmed", `/bookings/${id}/guide`);
    expect((await guide()).body).toMatchObject({ idRequired: true });
    expect((await get("ahmed", `/bookings/${id}`)).body.idRequired).toBe(true);
    await uploadId();
    expect((await guide()).status).toBe(409);
    await IdDocumentsModel.updateOne({}, { status: "accepted" });
    expect((await guide()).status).toBe(200);
    await IdDocumentsModel.deleteMany({});
    await put("admin", "/booking-rules", { requireId: false });
    expect((await guide()).status).toBe(200);
  });
});

describe("Guest accounts", () => {
  it("shows the ID status in the list of bookings", async () => {
    await stay(5, 7);
    await stay(5, 6, "mona");
    await stay(8, 9, "ahmed", { guestId: undefined, guestName: "walk-in" });
    await uploadId();
    const { bookings } = (await get("manager", "/bookings/manage")).body;
    expect(
      bookings.map((b: { guestName: string; idStatus: string }) => [
        b.guestName,
        b.idStatus,
      ]),
    ).toEqual([
      ["walk-in", null],
      ["mona", "not_uploaded"],
      ["ahmed", "pending"],
    ]);
    const own = (await get("ahmed", "/bookings?tab=upcoming")).body;
    expect(JSON.stringify(own)).not.toContain("idStatus");
  });

  it("lists guests with their bookings and payments", async () => {
    await stay(-9, -6);
    await stay(5, 7);
    await stay(9, 11, "ahmed", { status: "cancelled", cancellationFee: 1000 });
    await stay(5, 6, "mona");
    await uploadId();
    const all = await get("manager", "/guests/manage");
    expect(all.body.stats).toEqual({
      accounts: 2,
      newThisMonth: 2,
      booked: 2,
      returning: 1,
      idsToReview: 1,
    });
    const returning = await get("manager", "/guests/manage?tab=returning");
    expect(returning.body.guests).toMatchObject([
      { fullName: "Ahmed Hussein", bookings: 2, totalPaid: 6000, idStatus: "pending" },
    ]);
    const search = await get("manager", "/guests/manage?q=mona@");
    expect(search.body.total).toBe(1);
    expect((await get("content", "/guests/manage")).status).toBe(403);
  });

  it("shows a profile with private notes, and blocks an account", async () => {
    await stay(-9, -6);
    await rate(4);
    await put("ahmed", `/favorites/${apartmentId}`);
    const path = `/guests/manage/${ids.ahmed}`;
    const updated = await patch("manager", path, { notes: "Prefers high floors" });
    expect(updated.body).toMatchObject({
      notes: "Prefers high floors",
      stats: { nights: 5, averageStay: 2.5, averageRating: 4 },
      favorites: [{ title: "Olive Suite" }],
    });
    const mine = await get("ahmed", "/guests/me");
    expect(JSON.stringify(mine.body)).not.toContain("high floors");

    await patch("manager", path, { status: "blocked" });
    expect((await get("ahmed", "/guests/me")).status).toBe(401);
  });

  it("deletes the person but keeps the payments", async () => {
    const upcoming = await stay(5, 7);
    expect((await del("ahmed", "/guests/me")).status).toBe(409);
    await BookingsModel.updateOne({ _id: upcoming }, { status: "cancelled" });
    await rate(5);
    await publish((await ReviewsModel.findOne())!.id);
    await uploadId();
    const deleted = await del("ahmed", "/guests/me", { reason: "other" });
    expect(deleted.status).toBe(200);

    expect((await get("ahmed", "/guests/me")).status).toBe(401);
    expect(await IdDocumentsModel.countDocuments()).toBe(0);
    expect(await ReviewsModel.countDocuments()).toBe(0);
    expect((await ApartmentsModel.findOne())!.ratingCount).toBe(0);
    const bookings = await BookingsModel.find();
    expect(bookings).toHaveLength(2);
    bookings.forEach((booking) => {
      expect(booking.guestId).toBeUndefined();
      expect(booking.guestName).toBe("Deleted guest");
      expect(booking.amountPaid).toBe(2000);
    });
  });

  it("lets only an admin delete an account, with its name typed", async () => {
    const path = `/guests/manage/${ids.mona}`;
    const confirmed = { confirmName: "Mona Samir" };
    expect((await del("manager", path, confirmed)).status).toBe(403);
    expect((await del("admin", path, { confirmName: "Mona" })).status).toBe(400);
    expect((await del("admin", path, confirmed)).status).toBe(200);
  });

  it("changes the profile photo", async () => {
    const res = await put("ahmed", "/guests/me/photo").attach(
      "image",
      photo,
      "me.png",
    );
    const image = await request(app).get(`/api/images/${res.body.photoId}`);
    expect(image.status).toBe(200);
  });
});
