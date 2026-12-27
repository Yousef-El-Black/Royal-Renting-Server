import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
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
import ApartmentsModel from "../src/models/apartments.model";
import BookingRulesModel from "../src/models/bookingRules.model";
import BookingsModel from "../src/models/bookings.model";
import CampaignsModel from "../src/models/campaigns.model";
import CarBookingsModel from "../src/models/carBookings.model";
import DriversModel from "../src/models/drivers.model";
import GuestsModel from "../src/models/guests.model";
import NightsModel from "../src/models/nights.model";
import NotificationsModel from "../src/models/notifications.model";
import StaffModel from "../src/models/staff.model";
import { confirmBooking } from "../src/utils/bookings";
import { sendDueNotifications } from "../src/utils/dueNotifications";
import * as email from "../src/utils/email";
import { addDays, cairoTime, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let apartmentId: string;
const ids: Record<string, string> = {};
const tokens: Record<string, string> = {};
const today = todayInCairo();
const D = (days: number) => addDays(today, days);

const call =
  (method: "get" | "post" | "patch" | "delete") =>
  (as: string, path: string, body?: object) => {
    const req = request(app)
      [method](`/api${path}`)
      .set("Authorization", `Bearer ${tokens[as]}`);
    return body ? req.send(body) : req;
  };
const get = call("get");
const post = call("post");
const patch = call("patch");
const del = call("delete");

const inbox = async (as = "ahmed") =>
  (await get(as, "/notifications")).body.notifications as {
    key: string;
    title: string;
    body: string;
    opens: object;
  }[];
const keys = async (as = "ahmed") => (await inbox(as)).map(({ key }) => key);

let nextNumber = 1;
const stay = (from: number, to: number, extra = {}) =>
  BookingsModel.create({
    number: `RR-${nextNumber++}`,
    source: "app",
    guestId: ids.ahmed,
    guestName: "Ahmed",
    guestEmail: "ahmed@example.com",
    apartmentId,
    apartmentTitle: { ar: "جناح أوليف", en: "Olive Suite" },
    checkIn: D(from),
    checkOut: D(to),
    checkInTime: "14:00",
    checkOutTime: "12:00",
    adults: 2,
    nights: [{ date: D(from), price: 11700 }],
    serviceFee: 0,
    total: 11700,
    status: "confirmed",
    ...extra,
  });
// Access tokens last 15 minutes, so moving the clock needs new ones.
const accounts: ["guest" | "staff", string, mongoose.Types.ObjectId][] = [];
const signIn = async () => {
  for (const [type, name, id] of accounts) {
    tokens[name] = (await startSession(type, id, 864000)).accessToken;
  }
};
// Runs the job as if the clock in Cairo showed this day and time.
const runAt = async (days: number, time: string) => {
  vi.setSystemTime(cairoTime(D(days), time));
  await signIn();
  await sendDueNotifications();
};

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
  vi.restoreAllMocks();
});

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "log").mockImplementation(() => {});
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  accounts.length = 0;
  // These tests are about times, not about the ID rule.
  await BookingRulesModel.create({ requireId: false });
  for (const [name, language] of [
    ["ahmed", "en"],
    ["mona", "ar"],
  ]) {
    const guest = await GuestsModel.create({
      email: `${name}@example.com`,
      fullName: name,
      phone: "01000000000",
      language,
    });
    ids[name] = guest.id;
    accounts.push(["guest", name, guest._id]);
  }
  for (const [name, role] of [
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
    accounts.push(["staff", name, staff._id]);
  }
  await signIn();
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

describe("Booking messages", () => {
  it("tells the guest once when a booking is paid", async () => {
    const booking = await stay(10, 13, { status: "awaiting_payment" });
    await NightsModel.create({
      apartmentId,
      night: D(10),
      holderId: booking._id,
      expiresAt: new Date(Date.now() + 60_000),
    });
    const pay = () => confirmBooking(booking._id, { amount: 11700 });
    await Promise.all([pay(), pay()]);
    const list = await inbox();
    expect(list.map(({ key }) => key).sort()).toEqual([
      "booking_confirmed",
      "payment_received",
    ]);
    expect(list.find(({ key }) => key === "payment_received")).toMatchObject({
      title: "Payment received",
      body: `EGP 11,700 · Booking ${booking.number}`,
      opens: { screen: "booking", id: booking.id },
    });
    expect(JSON.stringify(list)).not.toMatch(/\{[A-Z]/);

    const send = vi.spyOn(email, "sendEmail").mockResolvedValue();
    await sendDueNotifications();
    await sendDueNotifications();
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[0][0]).toBe("ahmed@example.com");
    expect(await keys("mona")).toEqual([]);
  });

  it("follows the guest's switches and language", async () => {
    await GuestsModel.updateOne({ _id: ids.mona }, { fullName: "منى" });
    await patch("mona", "/guests/me", { notifications: { email: false } });
    const first = await stay(10, 13, {
      guestId: ids.mona,
      status: "awaiting_payment",
    });
    await confirmBooking(first._id, { amount: 100 });
    expect((await inbox("mona")).map(({ title }) => title)).toContain(
      "تم تأكيد حجزك",
    );
    expect(
      await NotificationsModel.countDocuments({ "email.status": "waiting" }),
    ).toBe(0);

    const me = await patch("mona", "/guests/me", {
      notifications: { bookingUpdates: false },
    });
    expect(me.body.notifications).toMatchObject({
      bookingUpdates: false,
      email: false,
      checkInGuide: true,
    });
    const second = await stay(20, 23, {
      guestId: ids.mona,
      status: "awaiting_payment",
    });
    await confirmBooking(second._id, { amount: 100 });
    expect(await inbox("mona")).toHaveLength(2);
  });

  it("explains a cancellation and a declined request", async () => {
    const booking = await stay(10, 13, { amountPaid: 11700 });
    await post("ahmed", `/bookings/${booking.id}/cancel`);
    const list = await get("accountant", "/bookings/manage/changes");
    const path = `/bookings/manage/changes/${list.body.requests[0]._id}`;
    await post("accountant", `${path}/decline`, { reason: "Please call us" });
    expect((await inbox())[0].body).toContain("Please call us");
    await post("accountant", `/bookings/manage/${booking.id}/cancel`);
    expect((await inbox())[0]).toMatchObject({
      key: "booking_cancelled",
      body: expect.stringContaining("Refund EGP 11,700"),
    });
  });

  it("keeps the booking when its message fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(NotificationsModel, "create").mockRejectedValue(new Error("down"));
    const booking = await stay(10, 13, { status: "awaiting_payment" });
    const paid = await confirmBooking(booking._id, { amount: 11700 });
    expect(paid.status).toBe("confirmed");
  });

  it("tries a failed email again later, then gives up", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const booking = await stay(10, 13, { status: "awaiting_payment" });
    await confirmBooking(booking._id, { amount: 11700 });
    await NotificationsModel.deleteOne({ key: "payment_received" });
    const send = vi
      .spyOn(email, "sendEmail")
      .mockRejectedValue(new Error("down"));
    await sendDueNotifications();
    await sendDueNotifications();
    expect(send).toHaveBeenCalledTimes(1);
    for (let round = 0; round < 8; round += 1) {
      vi.setSystemTime(Date.now() + 11 * 60_000);
      await sendDueNotifications();
    }
    expect(send).toHaveBeenCalledTimes(5);
    expect((await NotificationsModel.findOne())!.email!.status).toBe("failed");
  });
});

describe("Timed messages", () => {
  it("follows a stay from the day before arrival to the review", async () => {
    await stay(10, 13);
    await runAt(9, "13:59");
    expect(await keys()).toEqual([]);
    await runAt(9, "14:01");
    await runAt(9, "14:02");
    expect((await keys()).sort()).toEqual(["arrival_reminder", "guide_ready"]);
    await runAt(10, "11:01");
    expect(await keys()).toHaveLength(3);
    await runAt(13, "08:59");
    expect(await keys()).toHaveLength(3);
    await runAt(13, "09:01");
    expect((await inbox())[0]).toMatchObject({
      key: "checkout_reminder",
      body: expect.stringMatching(/12:00 pm/i),
    });
    await runAt(14, "11:59");
    expect(await keys()).toHaveLength(4);
    await runAt(14, "12:01");
    expect((await inbox())[0]).toMatchObject({
      key: "rate_stay",
      opens: { screen: "review" },
    });
    await runAt(15, "12:00");
    expect(await keys()).toHaveLength(5);
  });

  it("waits for the ID, and never sends the door code by email", async () => {
    await BookingRulesModel.updateOne({}, { requireId: true });
    await stay(10, 13, { doorCode: "7284" });
    await runAt(9, "15:00");
    expect(await keys()).toEqual(["arrival_reminder"]);
    await BookingRulesModel.updateOne({}, { requireId: false });
    await runAt(9, "15:01");
    expect(await keys()).toContain("guide_ready");
    expect(JSON.stringify(await NotificationsModel.find())).not.toContain("7284");
  });

  it("sends no late reminder for a last-minute booking or a cancelled one", async () => {
    vi.setSystemTime(cairoTime(D(10), "12:00"));
    await stay(10, 13);
    await stay(10, 13, { status: "cancelled" });
    await runAt(10, "12:01");
    expect(await keys()).toEqual(["guide_ready"]);
  });

  it("sends the driver's name 2 hours before pick-up, and again if it changes", async () => {
    const [karim, hossam] = await DriversModel.create([
      { name: "Karim", phone: "0100", licenceValidUntil: D(900) },
      { name: "Hossam", phone: "0100", licenceValidUntil: D(900) },
    ]);
    const place = { type: "address", text: { ar: "", en: "" } };
    const booking = await CarBookingsModel.create({
      number: "RC-1",
      source: "app",
      guestId: ids.ahmed,
      guestName: "Ahmed",
      carId: new mongoose.Types.ObjectId(),
      carName: { ar: "مرسيدس", en: "Mercedes" },
      service: "with_driver",
      pickUpAt: cairoTime(D(5), "10:00"),
      dropOffAt: cairoTime(D(6), "10:00"),
      from: place,
      to: place,
      days: 1,
      dayPrice: 1,
      airportFee: 0,
      total: 1,
      status: "confirmed",
      driverId: karim._id,
    });
    await runAt(5, "07:59");
    expect(await keys()).toEqual([]);
    await runAt(5, "08:01");
    await runAt(5, "08:02");
    expect((await inbox()).map(({ body }) => body.split(" ")[0])).toEqual([
      "Karim",
    ]);
    await CarBookingsModel.updateOne({ _id: booking._id }, { driverId: hossam._id });
    await runAt(5, "08:03");
    expect(await keys()).toHaveLength(2);
  });

  it("asks to finish a booking only when that message is on", async () => {
    await stay(10, 13, { status: "expired" });
    vi.setSystemTime(Date.now() + 61 * 60_000);
    await signIn();
    await sendDueNotifications();
    expect(await keys()).toEqual([]);
    await patch("content", "/notifications/messages/finish_booking", {
      app: { on: true },
    });
    await sendDueNotifications();
    expect(await keys()).toEqual(["finish_booking"]);
  });
});

describe("Dashboard messages", () => {
  const path = "/notifications/messages/booking_confirmed";

  it("edits a message, checks its variables and restores it", async () => {
    const edited = await patch("content", path, {
      app: { title: { en: "See you soon, {Guest name}" } },
    });
    expect(edited.body.app.title).toEqual({
      ar: "تم تأكيد حجزك",
      en: "See you soon, {Guest name}",
    });
    const wrong = { app: { title: { en: "{Door code}" } } };
    expect((await patch("content", path, wrong)).status).toBe(400);
    const booking = await stay(10, 13, { status: "awaiting_payment" });
    await confirmBooking(booking._id, { amount: 1 });
    expect((await inbox()).map(({ title }) => title)).toContain(
      "See you soon, Ahmed",
    );
    expect((await del("content", path)).body.app.title.en).toBe(
      "Your booking is confirmed",
    );
    expect((await get("manager", "/notifications/messages")).status).toBe(403);
  });

  it("protects the sign-in email", async () => {
    const code = "/notifications/messages/sign_in_code";
    const send = (body: object) => patch("content", code, body);
    expect((await send({ email: { on: false } })).status).toBe(409);
    expect((await send({ email: { body: { en: "Hi" } } })).status).toBe(400);
    const spy = vi.spyOn(email, "sendEmail").mockResolvedValue();
    await post("content", `${code}/test`, { language: "ar" }).expect(200);
    expect(spy.mock.calls[0]).toEqual([
      "content@example.com",
      "كود الدخول إلى رويال رينت",
      expect.stringContaining("0000"),
    ]);
  });
});

describe("Notifications written by staff", () => {
  const text = { title: { en: "New Year" }, body: { en: "Book now" } };

  it("reaches only guests who accept offers, once, at its time", async () => {
    await GuestsModel.updateOne({ _id: ids.ahmed }, { offersOptIn: true });
    const count = await get("content", "/notifications/audience?audience=offers");
    expect(count.body.guests).toBe(1);
    const sent = await post("content", "/notifications/campaigns", {
      ...text,
      audience: "offers",
      opens: { screen: "search" },
      sendAt: cairoTime(D(1), "19:00").toISOString(),
    });
    expect(sent.status).toBe(201);
    await runAt(1, "18:59");
    expect(await keys()).toEqual([]);
    await runAt(1, "19:01");
    // As if the server had stopped before it finished.
    await CampaignsModel.updateOne({}, { status: "sending" });
    await runAt(1, "19:20");
    expect(await inbox()).toMatchObject([
      { title: "New Year", opens: { screen: "search" } },
    ]);
    expect(await keys("mona")).toEqual([]);
    expect((await CampaignsModel.findOne())!).toMatchObject({
      status: "sent",
      sentCount: 1,
    });
  });

  it("sends to chosen guests in their language, and can be cancelled", async () => {
    const send = (body: object) =>
      post("content", "/notifications/campaigns", {
        audience: "selected",
        guestIds: [ids.ahmed, ids.mona],
        ...body,
      });
    expect((await send({ ...text, guestIds: [] })).status).toBe(400);
    expect((await send({ ...text, body: { ar: "احجز" } })).status).toBe(400);
    await send({
      title: { ar: "عام جديد", en: "New Year" },
      body: { ar: "احجز الآن", en: "Book now" },
    });
    await sendDueNotifications();
    expect((await inbox("mona"))[0].title).toBe("عام جديد");
    expect((await inbox("ahmed"))[0].title).toBe("New Year");

    const later = await send({
      ...text,
      sendAt: cairoTime(D(2), "10:00").toISOString(),
    });
    const path = `/notifications/campaigns/${later.body._id}`;
    expect((await del("content", path)).body.status).toBe("cancelled");
    expect((await del("content", path)).status).toBe(409);
    await runAt(2, "10:01");
    expect(await keys()).toHaveLength(1);
  });

  it("marks notifications as read for their owner only", async () => {
    const booking = await stay(10, 13, { status: "awaiting_payment" });
    await confirmBooking(booking._id, { amount: 1 });
    const unread = async () => (await get("ahmed", "/notifications")).body.unread;
    await post("mona", "/notifications/read");
    expect(await unread()).toBe(2);
    const first = (await get("ahmed", "/notifications")).body.notifications[0];
    await post("ahmed", "/notifications/read", { ids: [first._id] });
    expect(await unread()).toBe(1);
    await post("ahmed", "/notifications/read");
    expect(await unread()).toBe(0);
  });
});
