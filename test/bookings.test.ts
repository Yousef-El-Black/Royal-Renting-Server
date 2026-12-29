import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import app from "../src/app";
import ApartmentsModel from "../src/models/apartments.model";
import BookingRulesModel from "../src/models/bookingRules.model";
import BookingsModel from "../src/models/bookings.model";
import ChangeRequestsModel from "../src/models/changeRequests.model";
import GuestsModel from "../src/models/guests.model";
import NightsModel from "../src/models/nights.model";
import StaffModel from "../src/models/staff.model";
import { confirmBooking } from "../src/utils/bookings";
import { addDays, cairoTime, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let apartmentId: string;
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

const book = (from: number, to: number, as = "ahmed", extra = {}) =>
  post(as, "/bookings", {
    apartmentId,
    checkIn: D(from),
    checkOut: D(to),
    adults: 2,
    ...extra,
  });
const pay = (id: string) =>
  post("manager", `/bookings/manage/${id}/confirm-payment`, { method: "card" });
const bookAndPay = async (from: number, to: number, as = "ahmed") => {
  const created = await book(from, to, as);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect((await pay(created.body._id)).status).toBe(200);
  return created.body._id as string;
};
// Moves a booking in time, as if it had been made days ago.
const moveTo = async (id: string, from: number, to: number) => {
  const nights = Array.from({ length: to - from }, (_, i) => D(from + i));
  await BookingsModel.updateOne(
    { _id: id },
    {
      checkIn: D(from),
      checkOut: D(to),
      nights: nights.map((date) => ({ date, price: 1000 })),
    },
  );
  await NightsModel.deleteMany({ holderId: id });
  await NightsModel.insertMany(
    nights.map((night) => ({ apartmentId, night, holderId: id })),
  );
};
const taken = async (from: number, to: number) =>
  (
    await request(app).get(
      `/api/apartments/${apartmentId}/availability?from=${D(from)}&to=${D(to)}`,
    )
  ).body.takenNights;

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
  for (const name of ["ahmed", "mona"]) {
    const guest = await GuestsModel.create({
      email: `${name}@example.com`,
      fullName: name,
      phone: "01000000000",
    });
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
  const apartment = await ApartmentsModel.create({
    longitude: 31.4,
    latitude: 30,
    area: 140,
    guestCapacity: 4,
    baths: 2,
    bedrooms: 2,
    price: 1000,
    details: [{ lang: "en", title: "Olive Suite", address: "Building 31" }],
    checkInGuide: { wifiName: "RR_31", wifiPassword: "secret" },
  });
  apartmentId = apartment.id;
});

describe("Booking", () => {
  it("holds the dates, then confirms with a door code once paid", async () => {
    const created = await book(10, 13);
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({
      number: "RR-10001",
      status: "awaiting_payment",
      total: 3000,
      address: null,
    });
    expect(await taken(9, 14)).toEqual([D(10), D(11), D(12)]);

    const paid = await pay(created.body._id);
    expect(paid.body.doorCode.code).toMatch(/^\d{4}$/);
    const mine = await get("ahmed", `/bookings/${created.body._id}`);
    expect(mine.body).toMatchObject({
      status: "confirmed",
      address: "Building 31",
      amountPaid: 3000,
    });
    expect(JSON.stringify(mine.body)).not.toMatch(/doorCode|secret/);
    expect(await NightsModel.countDocuments({ expiresAt: null })).toBe(3);
  });

  it("lets only one of many simultaneous bookings take the same nights", async () => {
    // More accounts than one, because each has a limit of unpaid bookings.
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        book(10 + (i % 3), 14, i % 2 ? "ahmed" : "mona"),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(11);
    const winner = results.find((r) => r.status === 201)!.body;
    expect(await NightsModel.countDocuments()).toBe(winner.nightCount);
  });

  it("allows check-in on another guest's check-out day", async () => {
    await bookAndPay(10, 12);
    expect((await book(12, 14, "mona")).status).toBe(201);
    expect((await book(9, 11, "mona")).status).toBe(409);
  });

  it("frees the dates when the payment time ends", async () => {
    const { body } = await book(10, 13);
    const past = new Date(Date.now() - 1000);
    await BookingsModel.updateOne({ _id: body._id }, { holdExpiresAt: past });
    await NightsModel.updateMany({}, { expiresAt: past });
    expect(await taken(9, 14)).toEqual([]);
    expect((await book(11, 12, "mona")).status).toBe(201);
    expect((await get("ahmed", `/bookings/${body._id}`)).body.status).toBe(
      "expired",
    );
    // A late payment can't take back nights that someone else has now.
    expect((await pay(body._id)).status).toBe(409);
    expect((await NightsModel.find({ expiresAt: null })).length).toBe(0);
  });

  it("accepts a late payment when the dates are still free", async () => {
    const { body } = await book(10, 13);
    const past = new Date(Date.now() - 1000);
    await BookingsModel.updateOne({ _id: body._id }, { holdExpiresAt: past });
    await NightsModel.deleteMany({});
    expect((await pay(body._id)).body.status).toBe("confirmed");
    expect(await taken(9, 14)).toHaveLength(3);
  });

  it("confirms once when the same payment is reported twice", async () => {
    const { body } = await book(10, 13);
    const id = new mongoose.Types.ObjectId(body._id as string);
    const [a, b] = await Promise.all([
      confirmBooking(id, { amount: 3000 }),
      confirmBooking(id, { amount: 3000 }),
    ]);
    expect(a.doorCode).toBe(b.doorCode);
    expect((await BookingsModel.findById(id))!.amountPaid).toBe(3000);
  });

  it("applies the rules and the limit on unpaid bookings", async () => {
    expect((await book(10, 13, "ahmed", { adults: 5 })).status).toBe(400);
    expect((await book(-1, 3)).status).toBe(400);
    await GuestsModel.updateOne({ fullName: "mona" }, { fullName: "" });
    expect((await book(1, 2, "mona")).status).toBe(409);
    for (const start of [1, 3, 5]) {
      expect((await book(start, start + 1)).status).toBe(201);
    }
    expect((await book(7, 8)).status).toBe(409);
  });

  it("keeps a guest's bookings private", async () => {
    const id = await bookAndPay(10, 13);
    expect((await get("mona", `/bookings/${id}`)).status).toBe(404);
    expect((await post("mona", `/bookings/${id}/cancel`)).status).toBe(404);
    expect((await get("ahmed", `/bookings/manage/${id}`)).status).toBe(403);
    expect((await get("content", "/bookings/manage")).status).toBe(403);
    expect((await request(app).get("/api/bookings")).status).toBe(401);
  });

  it("sorts bookings into the app's tabs", async () => {
    const past = await bookAndPay(10, 12);
    await moveTo(past, -5, -3);
    const cancelled = await bookAndPay(20, 22);
    await post("admin", `/bookings/manage/${cancelled}/cancel`);
    const upcoming = await bookAndPay(30, 32);
    const ids = async (tab: string) =>
      (await get("ahmed", `/bookings?tab=${tab}`)).body.map(
        (b: { _id: string }) => b._id,
      );
    expect(await ids("upcoming")).toEqual([upcoming]);
    expect(await ids("past")).toEqual([past]);
    expect(await ids("cancelled")).toEqual([cancelled]);
    const completed = await get("manager", "/bookings/manage?tab=completed");
    expect(completed.body.bookings[0]).toMatchObject({ stage: "completed" });
  });
});

describe("Check-in guide", () => {
  it("opens a day before arrival, or when staff send it", async () => {
    const id = await bookAndPay(10, 13);
    const early = await get("ahmed", `/bookings/${id}/guide`);
    expect(early.status).toBe(409);
    expect(early.body.availableAt).toBe(
      cairoTime(D(9), "14:00").toISOString(),
    );
    await post("manager", `/bookings/manage/${id}/send-guide`);
    const code = await put("manager", `/bookings/manage/${id}/door-code`, {
      code: "5093",
    });
    expect(code.status).toBe(200);
    const guide = await get("ahmed", `/bookings/${id}/guide`);
    expect(guide.body).toMatchObject({
      doorCode: "5093",
      wifiPassword: "secret",
      address: "Building 31",
      validUntil: cairoTime(D(13), "12:00").toISOString(),
    });
    expect(
      (await put("accountant", `/bookings/manage/${id}/door-code`)).status,
    ).toBe(403);
  });
});

describe("Cancelling", () => {
  it("cancels an unpaid booking at once", async () => {
    const { body } = await book(10, 13);
    const res = await post("ahmed", `/bookings/${body._id}/cancel`);
    expect(res.body).toMatchObject({ cancelled: true });
    expect(await taken(9, 14)).toEqual([]);
  });

  it("waits for an accountant, then refunds what was promised", async () => {
    const id = await bookAndPay(10, 13);
    const res = await post("ahmed", `/bookings/${id}/cancel`, {
      reason: "Change of plans",
    });
    expect(res.status).toBe(202);
    expect(res.body.booking.openChange).toMatchObject({ difference: -3000 });
    expect(await taken(9, 14)).toHaveLength(3);

    const list = await get("accountant", "/bookings/manage/changes");
    expect(list.body).toMatchObject({ pending: 1 });
    const path = `/bookings/manage/changes/${list.body.requests[0]._id}/approve`;
    expect((await post("manager", path)).status).toBe(403);
    expect((await post("accountant", path)).status).toBe(200);
    expect((await post("accountant", path)).status).toBe(409);
    const mine = await get("ahmed", `/bookings/${id}`);
    expect(mine.body).toMatchObject({
      status: "cancelled",
      cancellationFee: 0,
      refunds: [{ amount: 3000, status: "pending" }],
    });
    expect(await taken(9, 14)).toEqual([]);
  });

  it("charges one night after the deadline", async () => {
    const id = await bookAndPay(10, 13);
    await moveTo(id, 1, 4);
    const terms = await get("ahmed", `/bookings/${id}/cancellation`);
    expect(terms.body).toMatchObject({
      free: false,
      cancellationFee: 1000,
      refundAmount: 2000,
    });
    await moveTo(id, -1, 2);
    expect((await post("ahmed", `/bookings/${id}/cancel`)).status).toBe(409);
  });

  it("refunds at once when that rule is on", async () => {
    await put("admin", "/booking-rules", { autoRefund: true });
    const id = await bookAndPay(10, 13);
    const res = await post("ahmed", `/bookings/${id}/cancel`);
    expect(res.body).toMatchObject({
      cancelled: true,
      booking: { refunds: [{ amount: 3000 }] },
    });
  });

  it("needs refund permission from staff when money was paid", async () => {
    const id = await bookAndPay(10, 13);
    const path = `/bookings/manage/${id}/cancel`;
    expect((await post("manager", path)).status).toBe(403);
    const res = await post("accountant", path, { fee: 500 });
    expect(res.body.refunds).toMatchObject([{ amount: 2500 }]);
  });
});

describe("Changing dates", () => {
  it("extends after approval and payment of the difference", async () => {
    const id = await bookAndPay(10, 13);
    await ApartmentsModel.updateOne({}, { price: 1500 });
    const body = { type: "extend", checkOut: D(15) };
    const preview = await post("ahmed", `/bookings/${id}/changes/preview`, body);
    // Nights already booked keep their old price.
    expect(preview.body).toMatchObject({ total: 6000, difference: 3000 });
    const change = await post("ahmed", `/bookings/${id}/changes`, body);
    expect(change.body.status).toBe("pending");
    expect((await post("ahmed", `/bookings/${id}/changes`, body)).status).toBe(
      409,
    );

    const path = `/bookings/manage/changes/${change.body._id}`;
    const approved = await post("manager", `${path}/approve`);
    expect(approved.body.status).toBe("awaiting_payment");
    expect(await taken(9, 16)).toHaveLength(5);
    expect((await get("ahmed", `/bookings/${id}`)).body.checkOut).toBe(D(13));

    const paid = await post("manager", `${path}/confirm-payment`);
    expect(paid.body).toMatchObject({
      checkOut: D(15),
      total: 6000,
      amountPaid: 6000,
      openChange: null,
    });
    expect(await NightsModel.countDocuments({ expiresAt: null })).toBe(5);
  });

  it("gives back the extra nights when the difference isn't paid", async () => {
    const id = await bookAndPay(10, 13);
    await put("admin", "/booking-rules", { autoApproveExtensions: true });
    const change = await post("ahmed", `/bookings/${id}/changes`, {
      type: "extend",
      checkOut: D(15),
    });
    expect(change.body.status).toBe("awaiting_payment");
    const past = new Date(Date.now() - 1000);
    await ChangeRequestsModel.updateOne({}, { holdExpiresAt: past });
    await NightsModel.updateMany({ expiresAt: { $ne: null } }, { expiresAt: past });
    expect(await taken(9, 16)).toHaveLength(3);
    expect((await get("ahmed", `/bookings/${id}`)).body).toMatchObject({
      checkOut: D(13),
      openChange: null,
    });
  });

  it("refuses an extension over another booking", async () => {
    const id = await bookAndPay(10, 13);
    await bookAndPay(14, 16, "mona");
    const change = await post("ahmed", `/bookings/${id}/changes`, {
      type: "extend",
      checkOut: D(15),
    });
    const path = `/bookings/manage/changes/${change.body._id}`;
    expect((await post("manager", `${path}/approve`)).status).toBe(409);
    expect(await taken(9, 17)).toEqual([D(10), D(11), D(12), D(14), D(15)]);
    const declined = await post("manager", `${path}/decline`, {
      reason: "Another guest arrives",
    });
    expect(declined.body.status).toBe("declined");
  });

  it("moves to a shorter stay, refunds the rest and frees old nights", async () => {
    const id = await bookAndPay(10, 13);
    const change = await post("manager", `/bookings/manage/${id}/changes`, {
      type: "dates",
      checkIn: D(12),
      checkOut: D(14),
    });
    expect(change.body.status).toBe("applied");
    expect(await taken(9, 16)).toEqual([D(12), D(13)]);
    const booking = await get("ahmed", `/bookings/${id}`);
    expect(booking.body).toMatchObject({
      checkIn: D(12),
      total: 2000,
      amountPaid: 2000,
      refunds: [{ amount: 1000 }],
    });
    // Cancelling later returns only what is left.
    const terms = await get("ahmed", `/bookings/${id}/cancellation`);
    expect(terms.body.refundAmount).toBe(2000);
  });

  it("stops guests changing dates too late, and checks the guest count", async () => {
    const id = await bookAndPay(10, 13);
    const guests = (adults: number) =>
      patch("ahmed", `/bookings/${id}/guests`, { adults });
    expect((await guests(4)).body.adults).toBe(4);
    expect((await guests(5)).status).toBe(400);
    await moveTo(id, 1, 4);
    const late = await post("ahmed", `/bookings/${id}/changes`, {
      type: "dates",
      checkIn: D(5),
      checkOut: D(8),
    });
    expect(late.status).toBe(409);
  });
});

describe("Calendar and rules", () => {
  it("blocks dates by hand for website bookings and frees them", async () => {
    const block = { apartmentId, from: D(10), to: D(12), reason: "website_booking" };
    const created = await post("manager", "/calendar/blocks", block);
    expect(created.status).toBe(201);
    expect((await book(11, 13)).status).toBe(409);
    expect((await post("manager", "/calendar/blocks", block)).status).toBe(409);
    await bookAndPay(12, 14);

    const search = (from: number, to: number) =>
      request(app).get(
        `/api/apartments/search?checkIn=${D(from)}&checkOut=${D(to)}`,
      );
    expect((await search(10, 11)).body.total).toBe(0);
    expect((await search(14, 16)).body.total).toBe(1);

    const calendar = await get("manager", `/calendar?from=${D(9)}&to=${D(20)}`);
    expect(calendar.body.apartments[0].entries).toMatchObject([
      { type: "block", status: "website_booking", from: D(10), to: D(12) },
      { type: "booking", status: "confirmed", label: "ahmed" },
    ]);
    await del("manager", `/calendar/blocks/${created.body._id}`).expect(200);
    expect(await taken(9, 12)).toEqual([]);
  });

  it("uses the dashboard's service fee and times", async () => {
    expect((await put("manager", "/booking-rules", {})).status).toBe(403);
    const saved = await put("admin", "/booking-rules", {
      serviceFee: 500,
      checkInTime: "15:00",
      minStay: 2,
    });
    expect(saved.body).toMatchObject({ serviceFee: 500, checkOutTime: "12:00" });
    expect(await BookingRulesModel.countDocuments()).toBe(1);
    expect((await book(10, 11)).body).toMatchObject({ minStay: 2 });
    expect((await book(10, 12)).body).toMatchObject({
      total: 2500,
      checkInTime: "15:00",
    });
    const invalid = await put("admin", "/booking-rules", { maxStay: 1 });
    expect(invalid.status).toBe(400);
  });

  it("lets staff add a paid booking from a phone call", async () => {
    await ApartmentsModel.updateOne({}, { bookingsPaused: true });
    const res = await post("manager", "/bookings/manage", {
      apartmentId,
      guestName: "Salma Ahmed",
      guestPhone: "01000000001",
      checkIn: D(3),
      checkOut: D(5),
      paidWith: "cash",
    });
    expect(res.body).toMatchObject({
      status: "confirmed",
      source: "staff",
      paymentMethod: "cash",
    });
    const found = await get("manager", "/bookings/manage?q=salma");
    expect(found.body.total).toBe(1);
  });

  it("doesn't delete an apartment that has upcoming bookings", async () => {
    await bookAndPay(10, 12);
    const res = await del("content", `/apartments/${apartmentId}`);
    expect(res.status).toBe(409);
  });

  it("reads Cairo time in winter and summer", () => {
    expect(cairoTime("2026-12-24", "14:00").toISOString()).toBe(
      "2026-12-24T12:00:00.000Z",
    );
    expect(cairoTime("2026-07-01", "14:00").toISOString()).toBe(
      "2026-07-01T11:00:00.000Z",
    );
  });
});
