import { writeFileSync } from "fs";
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
import AppVisitsModel from "../src/models/appVisits.model";
import AreasModel from "../src/models/areas.model";
import BlocksModel from "../src/models/blocks.model";
import BookingsModel from "../src/models/bookings.model";
import CarBookingsModel from "../src/models/carBookings.model";
import ChangeRequestsModel from "../src/models/changeRequests.model";
import GuestsModel from "../src/models/guests.model";
import StaffModel from "../src/models/staff.model";
import { cancelBooking, confirmBooking } from "../src/utils/bookings";
import { confirmCarBooking } from "../src/utils/carBookings";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
const tokens: Record<string, string> = {};
let apartmentIds: mongoose.Types.ObjectId[];
let guestId: mongoose.Types.ObjectId;

const get = (as: string, path: string, locale = "en") =>
  request(app)
    .get(`/api${path}`)
    .set("Authorization", `Bearer ${tokens[as]}`)
    .set("X-Locale", locale);
const file = (as: string, path: string, locale = "en") =>
  get(as, path, locale).buffer(true).parse((res, done) => {
    const chunks: Buffer[] = [];
    res.on("data", (chunk) => chunks.push(chunk));
    res.on("end", () => done(null, Buffer.concat(chunks)));
  });

let number = 1;
const stay = (checkIn: string, prices: number[], extra = {}) => {
  const nights = prices.map((price, index) => ({
    date: new Date(Date.parse(checkIn) + index * 86400000)
      .toISOString()
      .slice(0, 10),
    price,
  }));
  return BookingsModel.create({
    number: `RR-${number++}`,
    source: "app",
    guestId,
    guestName: "Ahmed Hussein",
    apartmentId: apartmentIds[0],
    apartmentTitle: { ar: "جناح أوليف", en: "Olive Suite" },
    checkIn,
    checkOut: new Date(Date.parse(checkIn) + prices.length * 86400000)
      .toISOString()
      .slice(0, 10),
    checkInTime: "14:00",
    checkOutTime: "12:00",
    adults: 2,
    nights,
    serviceFee: 0,
    total: prices.reduce((sum, price) => sum + price, 0),
    holdExpiresAt: new Date(Date.now() + 1800000),
    ...extra,
  });
};
const rental = (total: number) =>
  CarBookingsModel.create({
    number: `RC-${number++}`,
    source: "app",
    guestId,
    guestName: "Mona Samir",
    carId: new mongoose.Types.ObjectId(),
    carName: { ar: "مرسيدس", en: "Mercedes S-Class" },
    service: "with_driver",
    pickUpAt: new Date("2026-12-18T10:00:00Z"),
    dropOffAt: new Date("2026-12-20T10:00:00Z"),
    from: { type: "airport" },
    to: { type: "address" },
    days: 2,
    dayPrice: total / 2,
    airportFee: 0,
    total,
    holdExpiresAt: new Date(Date.now() + 1800000),
  });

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

const at = (time: string) => vi.setSystemTime(new Date(time));

beforeEach(async () => {
  await Promise.all(
    Object.values(mongoose.models).map((m) => m.deleteMany({})),
  );
  vi.useFakeTimers({ toFake: ["Date"] });
  at("2026-12-16T18:00:00Z");
  const areas = await AreasModel.create(
    ["Fifth Settlement", "Zamalek"].map((en, index) => ({
      name: { ar: ["التجمع الخامس", "الزمالك"][index], en },
      city: { ar: "القاهرة", en: "Cairo" },
    })),
  );
  const apartments = await ApartmentsModel.create(
    areas.map((area, index) => ({
      longitude: 31,
      latitude: 30,
      area: 100,
      areaId: area._id,
      guestCapacity: 4,
      baths: 1,
      bedrooms: 2,
      price: 1000,
      details: [
        { lang: "en", title: ["Olive Suite", "Lotus"][index], address: "A" },
        { lang: "ar", title: ["جناح Olive", "شقة لوتس"][index], address: "A" },
      ],
    })),
  );
  apartmentIds = apartments.map(({ _id }) => _id);
  const guest = await GuestsModel.create({
    email: "ahmed@example.com",
    fullName: "=Ahmed",
  });
  guestId = guest._id;
  for (const role of [
    "system_admin",
    "bookings_manager",
    "accountant",
    "content_manager",
  ] as const) {
    const staff = await StaffModel.create({
      name: role,
      email: `${role}@example.com`,
      role,
      status: "active",
      passwordHash: "x",
    });
    tokens[role] = (await startSession("staff", staff._id, 864000)).accessToken;
  }
});

// November: 5000. December: 6000 and 4000 for stays, 9000 for a car, and one
// stay of 3000 that is cancelled with a refund of 2000.
const sell = async () => {
  at("2026-11-20T10:00:00Z");
  const old = await stay("2026-11-25", [5000]);
  await confirmBooking(old._id, { amount: 5000, method: "cash" });
  at("2026-12-16T17:50:00Z");
  const first = await stay("2026-12-16", [3000, 3000]);
  await confirmBooking(first._id, { amount: 6000, method: "card" });
  const second = await stay("2026-12-30", [1000, 1000, 1000, 1000], {
    apartmentId: apartmentIds[1],
  });
  await confirmBooking(second._id, { amount: 4000, method: "wallet" });
  const car = await rental(9000);
  await confirmCarBooking(car._id, { amount: 9000, method: "card" });
  const third = await stay("2026-12-22", [3000]);
  const paid = await confirmBooking(third._id, { amount: 3000, method: "card" });
  await cancelBooking(paid, { fee: 1000 });
  await stay("2026-12-26", [2500]);
  at("2026-12-16T18:00:00Z");
};

describe("Payments", () => {
  it("lists every payment and refund with its number", async () => {
    await sell();
    const { body } = await get("accountant", "/payments");
    expect(body.stats).toEqual({
      collected: { amount: 22000, count: 4 },
      refunded: { amount: 0, count: 0 },
      netRevenue: 22000,
      awaitingApproval: { amount: 0, count: 0 },
      refundsToSend: { amount: 2000, count: 1 },
    });
    // Four payments, one refund and one booking that waits for its payment.
    expect(body.total).toBe(6);
    const numbers = body.transactions
      .map((row: { number: string | null }) => row.number)
      .filter(Boolean);
    expect(new Set(numbers).size).toBe(5);
    expect(numbers.every((n: string) => /^PM-\d+$/.test(n))).toBe(true);

    const pending = await get("accountant", "/payments?tab=pending");
    expect(pending.body.transactions).toMatchObject([
      { kind: "awaiting", amount: 2500, number: null },
    ]);
    const mona = await get("accountant", "/payments?q=mona");
    expect(mona.body.transactions).toMatchObject([
      { bookingType: "car", amount: 9000, unit: "Mercedes S-Class" },
    ]);
  });

  it("counts a refund only once it is sent", async () => {
    await sell();
    const list = await get("accountant", "/payments?tab=refunds");
    const [refund] = list.body.transactions;
    expect(refund).toMatchObject({ status: "refund_pending", amount: 2000 });
    const send = (as: string) =>
      request(app)
        .post(`/api/payments/refunds/${refund._id}/sent`)
        .set("Authorization", `Bearer ${tokens[as]}`);
    expect((await send("bookings_manager")).status).toBe(403);
    const both = await Promise.all([send("accountant"), send("accountant")]);
    expect(both.map(({ status }) => status).sort()).toEqual([200, 409]);

    const { stats, transactions } = (await get("accountant", "/payments")).body;
    expect(stats).toMatchObject({
      refunded: { amount: 2000, count: 1 },
      netRevenue: 20000,
      refundsToSend: { count: 0 },
    });
    expect(
      transactions.find((row: { kind: string }) => row.kind === "refund"),
    ).toMatchObject({ status: "refunded", staffName: "accountant" });
  });

  it("shows refunds that wait for approval", async () => {
    await sell();
    const booking = await BookingsModel.findOne({ total: 4000 });
    await ChangeRequestsModel.create({
      bookingId: booking!._id,
      type: "cancel",
      open: true,
      difference: -4000,
    });
    const { stats } = (await get("accountant", "/payments")).body;
    expect(stats.awaitingApproval).toEqual({ amount: 4000, count: 1 });
  });

  it("is only for staff who may see payments", async () => {
    for (const path of ["/payments", "/reports", "/reports/payments.xlsx"]) {
      expect((await get("bookings_manager", path)).status).toBe(403);
      expect((await get("content_manager", path)).status).toBe(403);
    }
  });
});

describe("Reports", () => {
  it("works out the numbers of the month", async () => {
    await sell();
    const { body } = await get("accountant", "/reports");
    expect(body).toMatchObject({
      period: { from: "2026-12-01", to: "2027-01-01" },
      netRevenue: 22000,
      previousNetRevenue: 5000,
      apartmentBookings: 2,
      carBookings: 1,
      nightsBooked: 6,
      averageNightlyRate: 1667,
      averageStay: 3,
      paymentMethods: [
        { method: "card", amount: 18000, percent: 82 },
        { method: "wallet", amount: 4000, percent: 18 },
      ],
    });
    expect(
      body.revenueBySource.map((s: { name: string; amount: number }) => [
        s.name,
        s.amount,
      ]),
    ).toEqual(
      expect.arrayContaining([
        ["Fifth Settlement", 9000],
        [null, 9000],
        ["Zamalek", 4000],
      ]),
    );
  });

  it("reads the period", async () => {
    await sell();
    const period = async (query: string) =>
      (await get("accountant", `/reports?${query}`)).body;
    // 16 December 2026 is a Wednesday.
    expect((await period("period=week")).period).toEqual({
      from: "2026-12-12",
      to: "2026-12-19",
    });
    expect(await period("period=quarter")).toMatchObject({
      period: { from: "2026-10-01", to: "2027-01-01" },
      previousPeriod: { from: "2026-07-01", to: "2026-10-01" },
      netRevenue: 27000,
    });
    expect((await period("period=year")).netRevenue).toBe(27000);
    expect(
      await period("period=custom&from=2026-11-20&to=2026-11-20"),
    ).toMatchObject({
      netRevenue: 5000,
      previousPeriod: { from: "2026-11-19", to: "2026-11-20" },
    });
    expect((await get("accountant", "/reports?period=custom")).status).toBe(400);
  });

  it("follows guests from opening the app to paying", async () => {
    await sell();
    const visit = (deviceId: string, platform: string, viewed?: boolean) =>
      request(app)
        .post("/api/reports/visits")
        .send({ deviceId, platform, viewed });
    await Promise.all([
      visit("device-0001", "ios"),
      visit("device-0001", "ios", true),
      visit("device-0001", "ios"),
      visit("device-0002", "ios"),
      visit("device-0003", "android", true),
    ]);
    at("2026-12-17T10:00:00Z");
    await visit("device-0001", "ios");
    expect(await AppVisitsModel.countDocuments()).toBe(4);
    expect((await visit("x", "ios")).status).toBe(400);
    at("2026-12-16T18:00:00Z");
    const { funnel, devices } = (await get("accountant", "/reports")).body;
    expect(funnel).toEqual([
      { step: "opened", count: 3, percent: null },
      { step: "viewed", count: 2, percent: 67 },
      { step: "started", count: 5, percent: 100 },
      { step: "paid", count: 4, percent: 80 },
    ]);
    expect(devices).toEqual({ ios: 67, android: 33 });
  });
});

describe("Overview", () => {
  it("sums up the month and today", async () => {
    await sell();
    await BlocksModel.create([
      {
        apartmentId: apartmentIds[1],
        from: "2026-12-01",
        to: "2026-12-11",
        reason: "website_booking",
        createdBy: "x",
      },
      {
        apartmentId: apartmentIds[1],
        from: "2026-12-11",
        to: "2026-12-13",
        reason: "maintenance",
        createdBy: "x",
      },
    ]);
    const { body } = await get("system_admin", "/reports/overview");
    expect(body).toMatchObject({
      today: "2026-12-16",
      revenue: { total: 22000, apartments: 13000, cars: 9000 },
      bookings: { total: 3, apartments: 2, cars: 1 },
      // 2 + 2 app nights and 10 website nights, of 62 less 2 in maintenance.
      occupancy: 23,
      guests: { total: 1, newThisMonth: 1 },
      needsAction: {
        changeRequests: 0,
        carsWithoutDriver: { count: 1, nextPickUpAt: "2026-12-18T10:00:00.000Z" },
      },
      departingToday: [],
    });
    expect(body.arrivingToday).toHaveLength(1);
    expect(body.monthlyRevenue).toEqual([
      { month: "2026-07", total: 0 },
      { month: "2026-08", total: 0 },
      { month: "2026-09", total: 0 },
      { month: "2026-10", total: 0 },
      { month: "2026-11", total: 5000 },
      { month: "2026-12", total: 22000 },
    ]);
    expect(body.latestBookings).toHaveLength(5);
  });

  it("hides money and guests from staff who may not see them", async () => {
    await sell();
    const manager = (await get("bookings_manager", "/reports/overview")).body;
    expect(manager).toMatchObject({ revenue: null, monthlyRevenue: null });
    expect(manager.latestBookings).toHaveLength(5);
    const editor = (await get("content_manager", "/reports/overview")).body;
    expect(editor).toMatchObject({ revenue: null, latestBookings: null });
  });
});

describe("Exports", () => {
  it("makes Excel files", async () => {
    await sell();
    for (const [as, name] of [
      ["accountant", "bookings"],
      ["accountant", "payments"],
      ["bookings_manager", "guests"],
    ]) {
      const res = await file(as, `/reports/${name}.xlsx`, "ar");
      expect(res.status).toBe(200);
      expect(res.headers["content-disposition"]).toContain(`${name}-2026-12`);
      expect(res.body.subarray(0, 2).toString()).toBe("PK");
      if (process.env.EXPORT_DIR) {
        writeFileSync(`${process.env.EXPORT_DIR}/${name}.xlsx`, res.body);
      }
    }
    expect((await get("accountant", "/reports/guests.xlsx")).status).toBe(403);
  });

  it("makes PDF files in both languages", async () => {
    await sell();
    const [payment] = (await get("accountant", "/payments?q=mona")).body
      .transactions;
    for (const path of [
      "/reports/report.pdf",
      "/reports/occupancy.pdf",
      `/payments/${payment.number}/receipt`,
    ]) {
      for (const locale of ["ar", "en"]) {
        const res = await file("accountant", path, locale);
        expect(res.status).toBe(200);
        expect(res.body.subarray(0, 5).toString()).toBe("%PDF-");
        if (process.env.EXPORT_DIR) {
          const name = path.replace(/\W+/g, "-");
          writeFileSync(`${process.env.EXPORT_DIR}/${name}${locale}.pdf`, res.body);
        }
      }
    }
    expect((await get("accountant", "/payments/PM-1/receipt")).status).toBe(404);
  });
});
