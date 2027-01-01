import { Request } from "express";
import { gt, lte } from "drizzle-orm";
import { countBy, filled, find, within, withoutEmpty } from "../db/queries";
import { getRules } from "../models/bookingRules.model";
import BookingsTable from "../models/bookings.model";
import CarBookingsTable, { CarBooking } from "../models/carBookings.model";
import CarsTable, { Car } from "../models/cars.model";
import CarTypesTable from "../models/carTypes.model";
import DriversTable, { Driver } from "../models/drivers.model";
import { imageUrl } from "./images";
import { pickText, requestLanguage } from "./locale";
import { findRefunds } from "./payments";
import { addDays, cairoTime, todayInCairo } from "./pricing";

const photos = (req: Request, car: Car) =>
  car.photoIds.map((imageId) => ({ imageId, url: imageUrl(req, imageId) }));

const cover = (req: Request, car?: Car) =>
  car?.photoIds[0] ? imageUrl(req, car.photoIds[0]) : null;

const byId = <T extends { _id: string }>(items: T[]) =>
  new Map(items.map((item) => [item._id, item]));

// What guests see: never the plate.
export const toGuestCars = async (req: Request, cars: Car[]) => {
  const lang = requestLanguage(req);
  const types = byId(
    await find(CarTypesTable, { _id: cars.map((c) => c.typeId) }),
  );
  return cars.map((car) => ({
    _id: car._id,
    name: pickText(car.name, lang),
    description: pickText(car.description, lang),
    color: pickText(car.color, lang),
    type: {
      _id: car.typeId,
      name: pickText(types.get(car.typeId)?.name, lang),
    },
    modelYear: car.modelYear,
    seats: car.seats,
    gearbox: car.gearbox,
    airConditioning: car.airConditioning,
    priceWithDriver: car.priceWithDriver ?? null,
    priceSelfDrive: car.priceSelfDrive ?? null,
    includes: car.includes.map((item) => item[lang]),
    photos: photos(req, car),
  }));
};

// The start and end of this month in Cairo, for "Trips this month".
const thisMonth = () => {
  const first = `${todayInCairo().slice(0, 7)}-01`;
  const next = `${addDays(first, 31).slice(0, 7)}-01`;
  return { from: cairoTime(first, "00:00"), to: cairoTime(next, "00:00") };
};

const countThisMonth = (field: "carId" | "driverId") =>
  countBy(CarBookingsTable, CarBookingsTable[field], [
    { status: "confirmed" },
    within(CarBookingsTable.pickUpAt, thisMonth()),
  ]);

const onTheRoad = () => {
  const now = new Date();
  return find(CarBookingsTable, [
    { status: "confirmed" },
    lte(CarBookingsTable.pickUpAt, now),
    gt(CarBookingsTable.dropOffAt, now),
  ]);
};

export const toStaffCars = async (req: Request, cars: Car[]) => {
  const [counts, current] = await Promise.all([
    countThisMonth("carId"),
    onTheRoad(),
  ]);
  const out = new Set(current.map(({ carId }) => carId));
  return cars.map((car) => ({
    ...withoutEmpty(car),
    photos: photos(req, car),
    withGuestNow: out.has(car._id),
    bookingsThisMonth: counts.get(car._id) ?? 0,
  }));
};

export const toStaffDrivers = async (drivers: Driver[]) => {
  const [counts, current] = await Promise.all([
    countThisMonth("driverId"),
    onTheRoad(),
  ]);
  const out = new Set(current.map(({ driverId }) => driverId));
  return drivers.map((driver) => ({
    ...withoutEmpty(driver),
    tripsThisMonth: counts.get(driver._id) ?? 0,
    status: out.has(driver._id)
      ? "on_trip"
      : driver.active
        ? "available"
        : "inactive",
  }));
};

const stage = (booking: CarBooking) => {
  if (booking.status !== "confirmed") return booking.status;
  const now = new Date();
  if (booking.dropOffAt <= now) return "completed";
  if (booking.service === "with_driver" && !booking.driverId) {
    return "needs_driver";
  }
  return booking.pickUpAt <= now ? "in_progress" : "confirmed";
};

const summary = (
  req: Request,
  booking: CarBooking,
  { cars, refunds }: Awaited<ReturnType<typeof loadRelated>>,
) => {
  const car = cars.get(booking.carId);
  const lang = requestLanguage(req);
  return {
    _id: booking._id,
    number: booking.number,
    status: booking.status,
    car: {
      _id: booking.carId,
      name: pickText(booking.carName, lang),
      seats: car?.seats ?? null,
      cover: cover(req, car),
    },
    service: booking.service,
    pickUpAt: booking.pickUpAt,
    dropOffAt: booking.dropOffAt,
    from: {
      type: booking.from?.type,
      text: pickText(booking.from?.text, lang),
    },
    to: { type: booking.to?.type, text: pickText(booking.to?.text, lang) },
    days: booking.days,
    dayPrice: booking.dayPrice,
    airportFee: booking.airportFee,
    total: booking.total,
    amountPaid: booking.amountPaid,
    paymentMethod: booking.paymentMethod ?? null,
    payUntil: booking.holdExpiresAt ?? null,
    refunds: refunds(booking._id),
    cancelledAt: booking.cancelledAt ?? null,
    cancellationFee: booking.cancellationFee ?? null,
  };
};

const cancelRequestView = ({ cancelRequest }: CarBooking) =>
  cancelRequest
    ? {
        status: cancelRequest.status,
        reason: cancelRequest.reason ?? null,
        cancellationFee: cancelRequest.fee,
        requestedAt: cancelRequest.requestedAt,
        declineReason: cancelRequest.declineReason ?? null,
      }
    : null;

const loadRelated = async (bookings: CarBooking[]) => {
  const [cars, drivers, refunds] = await Promise.all([
    find(CarsTable, { _id: bookings.map((b) => b.carId) }),
    find(DriversTable, { _id: filled(bookings.map((b) => b.driverId)) }),
    findRefunds(bookings.map((b) => b._id)),
  ]);
  return { cars: byId(cars), drivers: byId(drivers), refunds };
};

export const toGuestCarBookings = async (
  req: Request,
  bookings: CarBooking[],
) => {
  const related = await loadRelated(bookings);
  const { driverDetailsHours } = await getRules();
  const now = new Date();
  return bookings.map((booking) => {
    const automatic = booking.sendDetailsAutomatically
      ? new Date(booking.pickUpAt.getTime() - driverDetailsHours * 3_600_000)
      : null;
    const visible =
      booking.status === "confirmed" &&
      (!!booking.detailsSentAt || (!!automatic && automatic <= now));
    const driver = visible ? related.drivers.get(booking.driverId ?? "") : null;
    return {
      ...summary(req, booking, related),
      apartmentBookingId: booking.apartmentBookingId ?? null,
      cancelRequest: cancelRequestView(booking),
      detailsAvailableAt: booking.detailsSentAt ?? automatic,
      plate: visible && booking.plate ? booking.plate : null,
      driver: driver
        ? {
            name: driver.name,
            phone: driver.phone,
            rating: driver.rating ?? null,
          }
        : null,
    };
  });
};

export const toStaffCarBookings = async (
  req: Request,
  bookings: CarBooking[],
) => {
  const [related, linked] = await Promise.all([
    loadRelated(bookings),
    find(BookingsTable, {
      _id: filled(bookings.map((b) => b.apartmentBookingId)),
    }),
  ]);
  const apartmentBookings = byId(linked);
  return bookings.map((booking) => {
    const driver = related.drivers.get(booking.driverId ?? "");
    return {
      ...summary(req, booking, related),
      stage: stage(booking),
      source: booking.source,
      guestId: booking.guestId ?? null,
      guestName: booking.guestName,
      guestPhone: booking.guestPhone,
      guestEmail: booking.guestEmail,
      apartmentBooking: booking.apartmentBookingId
        ? {
            _id: booking.apartmentBookingId,
            number: apartmentBookings.get(booking.apartmentBookingId)?.number,
          }
        : null,
      driver: driver
        ? { _id: driver._id, name: driver.name, phone: driver.phone }
        : null,
      plate: booking.plate,
      sendDetailsAutomatically: booking.sendDetailsAutomatically,
      detailsSentAt: booking.detailsSentAt ?? null,
      cancelReason: booking.cancelReason ?? null,
      cancelRequest: cancelRequestView(booking),
      activity: booking.activity,
      createdAt: booking.createdAt,
    };
  });
};
