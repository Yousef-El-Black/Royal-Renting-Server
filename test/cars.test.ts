import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import app from "../src/app";
import ApartmentsModel from "../src/models/apartments.model";
import BookingsModel from "../src/models/bookings.model";
import CarBookingsModel from "../src/models/carBookings.model";
import GuestsModel from "../src/models/guests.model";
import SchedulesModel from "../src/models/schedules.model";
import StaffModel from "../src/models/staff.model";
import { addDays, todayInCairo } from "../src/utils/pricing";
import { startSession } from "../src/utils/sessions";

let mongo: MongoMemoryServer;
let typeId: string;
let carId: string;
let karim: string;
let hossam: string;
const tokens: Record<string, string> = {};
const today = todayInCairo();
const D = (days: number) => addDays(today, days);
const T = (days: number, time = "10:00") => `${D(days)}T${time}`;

const call =
  (method: "get" | "post" | "put" | "delete") =>
  (as: string, path: string, body?: object) => {
    const req = request(app)
      [method](`/api${path}`)
      .set("Authorization", `Bearer ${tokens[as]}`);
    return body ? req.send(body) : req;
  };
const get = call("get");
const post = call("post");
const put = call("put");
const del = call("delete");
const open = (path: string) => request(app).get(`/api${path}`);

const address = { type: "address", text: "12 Road 9, Maadi" };
const airport = { type: "airport", text: "Cairo Airport · Terminal 3" };
const rental = (from: number, to: number, extra = {}) => ({
  carId,
  service: "with_driver",
  pickUp: T(from),
  dropOff: T(to),
  from: address,
  to: address,
  ...extra,
});
const book = (from: number, to: number, as = "ahmed", extra = {}) =>
  post(as, "/car-bookings", rental(from, to, extra));
const pay = (id: string) =>
  post("manager", `/car-bookings/manage/${id}/confirm-payment`, {
    method: "card",
  });
const bookAndPay = async (from: number, to: number, as = "ahmed", extra = {}) => {
  const created = await book(from, to, as, extra);
  expect(created.status, JSON.stringify(created.body)).toBe(201);
  expect((await pay(created.body._id)).status).toBe(200);
  return created.body._id as string;
};
const assign = (id: string, driverId: string, extra = {}) =>
  put("manager", `/car-bookings/manage/${id}/driver`, { driverId, ...extra });
const busy = async () =>
  (await open(`/cars/${carId}/availability`)).body.busy.length;
const moveTo = (id: string, pickUpHours: number, dropOffHours: number) => {
  const at = (hours: number) => new Date(Date.now() + hours * 3_600_000);
  return CarBookingsModel.updateOne(
    { _id: id },
    { pickUpAt: at(pickUpHours), dropOffAt: at(dropOffHours) },
  );
};

const carBody = () => ({
  name: { ar: "مرسيدس S-Class 2025", en: "Mercedes S-Class 2025" },
  description: { ar: "سيدان فاخرة", en: "Luxury sedan" },
  typeId,
  modelYear: 2025,
  seats: 4,
  plate: "4825 TBA",
  priceWithDriver: 8500,
  includes: [{ ar: "تأمين شامل", en: "Comprehensive insurance" }],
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
  const type = await post("content", "/car-types", {
    name: { ar: "سيدان", en: "Sedan" },
  });
  typeId = type.body._id;
  carId = (await post("content", "/cars", carBody())).body._id;
  const driver = async (name: string, licenceValidUntil: string) =>
    (
      await post("manager", "/drivers", {
        name,
        phone: "0100 000 0001",
        licenceValidUntil,
        rating: 4.9,
      })
    ).body._id;
  karim = await driver("Karim Mahmoud", D(900));
  hossam = await driver("Hossam Adel", D(900));
});

describe("Fleet", () => {
  it("shows cars to guests without the plate, and filters them", async () => {
    const list = await open("/cars").set("X-Locale", "ar");
    expect(list.body[0]).toMatchObject({
      name: "مرسيدس S-Class 2025",
      type: { name: "سيدان" },
      priceWithDriver: 8500,
      priceSelfDrive: null,
      includes: ["تأمين شامل"],
    });
    expect(JSON.stringify(list.body)).not.toContain("4825");
    expect((await open("/cars?service=self_drive")).body).toEqual([]);
    expect((await open(`/cars?typeId=${typeId}`)).body).toHaveLength(1);

    await put("content", `/cars/${carId}`, { visible: false });
    expect((await open("/cars")).body).toEqual([]);
    expect((await open(`/cars/${carId}`)).status).toBe(404);
    expect((await book(5, 6)).status).toBe(404);
  });

  it("protects the fleet and checks its data", async () => {
    expect((await post("manager", "/cars", carBody())).status).toBe(403);
    expect((await get("ahmed", "/cars/manage")).status).toBe(403);
    expect((await open("/drivers")).status).toBe(401);
    const noPrice = { ...carBody(), priceWithDriver: null };
    expect((await post("content", "/cars", noPrice)).status).toBe(400);
    expect((await del("content", `/car-types/${typeId}`)).status).toBe(409);
  });

  it("shows who is on the road and this month's trips", async () => {
    const id = await bookAndPay(5, 6);
    await assign(id, karim);
    await moveTo(id, -0.01, 5);
    const [car] = (await get("manager", "/cars/manage")).body;
    expect(car).toMatchObject({ withGuestNow: true, plate: "4825 TBA" });
    const drivers = (await get("manager", "/drivers")).body;
    expect(drivers.map((d: { status: string }) => d.status)).toEqual([
      "available",
      "on_trip",
    ]);
    expect((await del("content", `/cars/${carId}`)).status).toBe(409);
    expect((await del("manager", `/drivers/${karim}`)).status).toBe(409);
    expect((await del("manager", `/drivers/${hossam}`)).status).toBe(200);
  });
});

describe("Price", () => {
  const quote = (query: string) => open(`/cars/${carId}/quote?${query}`);

  it("adds the airport fee, as in the design", async () => {
    const res = await quote(
      `service=with_driver&pickUp=${T(5)}&dropOff=${T(8)}&airport=true`,
    );
    expect(res.body).toEqual({
      days: 3,
      dayPrice: 8500,
      subtotal: 25500,
      airportFee: 600,
      total: 26100,
    });
  });

  it("counts part of a day as a day", async () => {
    const res = await quote(
      `service=with_driver&pickUp=${T(5)}&dropOff=${T(6, "11:00")}`,
    );
    expect(res.body).toMatchObject({ days: 2, total: 17000 });
  });

  it("refuses closed hours, past times and services that aren't offered", async () => {
    const status = async (service: string, pickUp: string, dropOff: string) =>
      (await quote(`service=${service}&pickUp=${pickUp}&dropOff=${dropOff}`))
        .status;
    expect(await status("with_driver", T(5, "07:30"), T(6))).toBe(400);
    expect(await status("with_driver", T(5, "23:30"), T(6))).toBe(200);
    expect(await status("with_driver", T(5, "00:00"), T(6))).toBe(200);
    expect(await status("with_driver", T(-1), T(1))).toBe(400);
    expect(await status("with_driver", T(6), T(5))).toBe(400);
    expect(await status("self_drive", T(5), T(6))).toBe(409);
  });
});

describe("Car booking", () => {
  it("holds the car, then confirms it once paid", async () => {
    const created = await book(5, 8, "ahmed", { to: airport });
    expect(created.body).toMatchObject({
      number: "RC-10001",
      status: "awaiting_payment",
      total: 26100,
      plate: null,
      driver: null,
    });
    expect(await busy()).toBe(1);
    expect((await pay(created.body._id)).body).toMatchObject({
      status: "confirmed",
      stage: "needs_driver",
      amountPaid: 26100,
    });
    expect((await SchedulesModel.findById(carId))!.periods).toMatchObject([
      { expiresAt: null },
    ]);
  });

  it("lets only one of many simultaneous bookings take the car", async () => {
    const results = await Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        book(5 + (i % 3), 8, i % 2 ? "ahmed" : "mona"),
      ),
    );
    const statuses = results.map((r) => r.status);
    expect(statuses.filter((s) => s === 201)).toHaveLength(1);
    expect(statuses.filter((s) => s === 409)).toHaveLength(11);
    expect((await SchedulesModel.findById(carId))!.periods).toHaveLength(1);
  });

  it("allows a pick-up at the moment another rental ends", async () => {
    await bookAndPay(5, 6);
    expect((await book(6, 7, "mona")).status).toBe(201);
    expect((await book(5, 6, "mona", { pickUp: T(5, "12:00") })).status).toBe(
      409,
    );
    const free = (from: number, to: number) =>
      open(`/cars?pickUp=${T(from)}&dropOff=${T(to)}`);
    expect((await free(5, 7)).body).toHaveLength(0);
    expect((await free(7, 8)).body).toHaveLength(1);
  });

  it("frees the car when the payment time ends", async () => {
    const { body } = await book(5, 8);
    const past = new Date(Date.now() - 1000);
    await CarBookingsModel.updateOne({ _id: body._id }, { holdExpiresAt: past });
    await SchedulesModel.updateOne(
      { _id: carId },
      { $set: { "periods.0.expiresAt": past } },
    );
    expect(await busy()).toBe(0);
    expect((await book(6, 7, "mona")).status).toBe(201);
    // A late payment can't take the car back from someone else.
    expect((await pay(body._id)).status).toBe(409);
    expect((await get("ahmed", `/car-bookings/${body._id}`)).body.status).toBe(
      "expired",
    );
  });

  it("delivers to the address of the guest's own apartment booking", async () => {
    const apartment = await ApartmentsModel.create({
      longitude: 31.4,
      latitude: 30,
      area: 140,
      guestCapacity: 4,
      baths: 2,
      bedrooms: 2,
      price: 1000,
      details: [{ lang: "en", title: "Olive Suite", address: "Building 31" }],
    });
    const stay = await post("ahmed", "/bookings", {
      apartmentId: apartment.id,
      checkIn: D(5),
      checkOut: D(8),
      adults: 2,
    });
    const link = { apartmentBookingId: stay.body._id, from: { type: "apartment" } };
    expect((await book(5, 8, "ahmed", link)).status).toBe(400);
    await BookingsModel.updateOne({ _id: stay.body._id }, { status: "confirmed" });
    expect((await book(5, 8, "mona", link)).status).toBe(400);
    expect((await book(5, 8, "ahmed", { from: link.from })).status).toBe(400);
    const created = await book(5, 8, "ahmed", link);
    expect(created.body.from).toEqual({ type: "apartment", text: "Olive Suite" });
    const staff = await get("manager", `/car-bookings/manage/${created.body._id}`);
    expect(staff.body.apartmentBooking.number).toBe(stay.body.number);
  });

  it("asks for a licence before a self-drive booking", async () => {
    await put("content", `/cars/${carId}`, { priceSelfDrive: 7000 });
    const selfDrive = { service: "self_drive" };
    expect((await book(5, 6, "ahmed", selfDrive)).status).toBe(400);
    const id = await bookAndPay(5, 6, "ahmed", { ...selfDrive, hasLicence: true });
    expect((await assign(id, karim)).status).toBe(409);
    const list = await get("manager", "/car-bookings/manage?tab=confirmed");
    expect(list.body.bookings[0]).toMatchObject({ stage: "confirmed", total: 7000 });
  });

  it("keeps bookings private and sorted into tabs", async () => {
    const id = await bookAndPay(5, 6);
    expect((await get("mona", `/car-bookings/${id}`)).status).toBe(404);
    expect((await get("ahmed", "/car-bookings/manage")).status).toBe(403);
    expect((await get("content", "/car-bookings/manage")).status).toBe(403);
    await moveTo(id, -30, -6);
    expect((await get("ahmed", "/car-bookings")).body).toEqual([]);
    expect((await get("ahmed", "/car-bookings?tab=past")).body).toHaveLength(1);
    const done = await get("manager", "/car-bookings/manage?tab=completed");
    expect(done.body.bookings[0].stage).toBe("completed");
  });

  it("lets staff add a paid booking from a phone call", async () => {
    const res = await post("manager", "/car-bookings/manage", {
      ...rental(5, 6),
      guestName: "Salma Ahmed",
      guestPhone: "01000000001",
      paidWith: "cash",
    });
    expect(res.body).toMatchObject({ status: "confirmed", source: "staff" });
    const found = await get("manager", "/car-bookings/manage?q=salma");
    expect(found.body).toMatchObject({ total: 1, needingDriver: 1 });
  });
});

describe("Drivers", () => {
  it("shows the driver to the guest 2 hours before pick-up", async () => {
    const id = await bookAndPay(5, 6);
    const assigned = await assign(id, karim, { plate: "ABC 1234" });
    expect(assigned.body).toMatchObject({
      stage: "confirmed",
      driver: { name: "Karim Mahmoud" },
      plate: "ABC 1234",
    });
    const mine = async () => (await get("ahmed", `/car-bookings/${id}`)).body;
    expect(await mine()).toMatchObject({ driver: null, plate: null });
    await moveTo(id, 3, 24);
    expect((await mine()).driver).toBeNull();
    await moveTo(id, 1.9, 24);
    expect(await mine()).toMatchObject({
      driver: { name: "Karim Mahmoud", rating: 4.9 },
      plate: "ABC 1234",
    });
  });

  it("shows the driver early only when staff send the details", async () => {
    const id = await bookAndPay(5, 6);
    const send = () => post("manager", `/car-bookings/manage/${id}/send-driver`);
    expect((await send()).status).toBe(409);
    await assign(id, karim, { sendDetailsAutomatically: false });
    await moveTo(id, 1, 24);
    const mine = async () => (await get("ahmed", `/car-bookings/${id}`)).body;
    expect((await mine()).driver).toBeNull();
    expect((await send()).status).toBe(200);
    expect((await mine()).driver.name).toBe("Karim Mahmoud");
  });

  it("never gives a driver two trips at once", async () => {
    const second = await post("content", "/cars", carBody());
    const a = await bookAndPay(5, 8);
    const b = await bookAndPay(7, 9, "mona", { carId: second.body._id });
    const results = await Promise.all([assign(a, karim), assign(b, karim)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const [done, waiting] = results[0].status === 200 ? [a, b] : [b, a];
    const options = await get("manager", `/car-bookings/manage/${waiting}/drivers`);
    expect(options.body).toMatchObject([
      { name: "Hossam Adel", status: "available" },
      { name: "Karim Mahmoud", status: "busy" },
    ]);
    // Changing the driver frees the first one.
    expect((await assign(done, hossam)).status).toBe(200);
    expect((await assign(waiting, karim)).status).toBe(200);
  });

  it("refuses a licence that expires during the trip", async () => {
    await put("manager", `/drivers/${karim}`, { licenceValidUntil: D(6) });
    const id = await bookAndPay(5, 8);
    expect((await assign(id, karim)).status).toBe(409);
    await put("manager", `/drivers/${hossam}`, { active: false });
    expect((await assign(id, hossam)).status).toBe(409);
  });
});

describe("Cancelling", () => {
  it("waits for approval, then frees the car and the driver", async () => {
    const id = await bookAndPay(5, 8);
    await assign(id, karim);
    const asked = await post("ahmed", `/car-bookings/${id}/cancel`, {
      reason: "Change of plans",
    });
    expect(asked.status).toBe(202);
    expect(asked.body.booking.cancelRequest).toMatchObject({
      status: "pending",
      cancellationFee: 0,
    });
    expect((await post("ahmed", `/car-bookings/${id}/cancel`)).status).toBe(409);
    const list = await get("accountant", "/car-bookings/manage?tab=cancel_requested");
    expect(list.body).toMatchObject({ total: 1, cancelRequests: 1 });

    const path = `/car-bookings/manage/${id}/cancel`;
    expect((await post("manager", path)).status).toBe(403);
    expect((await post("accountant", path)).body).toMatchObject({
      status: "cancelled",
      cancelReason: "Change of plans",
      cancelRequest: { status: "approved" },
      refunds: [{ amount: 25500, status: "pending" }],
    });
    expect(await busy()).toBe(0);
    expect((await SchedulesModel.findById(karim))!.periods).toHaveLength(0);
  });

  it("charges one day after the 24-hour deadline", async () => {
    const id = await bookAndPay(5, 8);
    await moveTo(id, 23, 90);
    const terms = await get("ahmed", `/car-bookings/${id}/cancellation`);
    expect(terms.body).toMatchObject({
      free: false,
      cancellationFee: 8500,
      refundAmount: 17000,
    });
    await moveTo(id, -1, 90);
    expect((await post("ahmed", `/car-bookings/${id}/cancel`)).status).toBe(409);
  });

  it("declines a request, and cancels at once when refunds are automatic", async () => {
    const id = await bookAndPay(5, 8);
    await post("ahmed", `/car-bookings/${id}/cancel`);
    const path = `/car-bookings/manage/${id}/decline-cancellation`;
    const declined = await post("accountant", path, { reason: "Call us" });
    expect(declined.body.cancelRequest).toMatchObject({ status: "declined" });
    expect((await post("accountant", path, { reason: "Again" })).status).toBe(409);

    await put("admin", "/booking-rules", { autoRefund: true });
    const res = await post("ahmed", `/car-bookings/${id}/cancel`);
    expect(res.body).toMatchObject({ cancelled: true });
  });
});

describe("Blocks and rules", () => {
  it("blocks a car's dates and frees them", async () => {
    const path = `/cars/${carId}/blocks`;
    const block = { from: D(5), to: D(7), reason: "maintenance" };
    const created = await post("manager", path, block);
    expect(created.status).toBe(201);
    expect((await post("manager", path, block)).status).toBe(409);
    expect((await book(6, 8)).status).toBe(409);
    expect((await get("manager", path)).body).toHaveLength(1);
    await del("manager", `${path}/${created.body._id}`).expect(200);
    expect((await book(6, 8)).status).toBe(201);
  });

  it("uses the dashboard's fee, hours and minimum", async () => {
    await put("admin", "/booking-rules", {
      airportFee: 750,
      carMinDays: 2,
      carHoursFrom: "09:00",
      carHoursTo: "18:00",
    });
    expect((await book(5, 6)).body).toMatchObject({ minDays: 2 });
    const late = { pickUp: T(5, "19:00") };
    expect((await book(5, 7, "ahmed", late)).status).toBe(400);
    const res = await book(5, 7, "ahmed", { from: airport });
    expect(res.body).toMatchObject({ airportFee: 750, total: 17750 });
  });
});
