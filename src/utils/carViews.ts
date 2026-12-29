import { Request } from "express";
import { getRules } from "../models/bookingRules.model";
import BookingsModel from "../models/bookings.model";
import CarBookingsModel, { CarBooking } from "../models/carBookings.model";
import CarsModel, { Car } from "../models/cars.model";
import CarTypesModel from "../models/carTypes.model";
import DriversModel, { Driver } from "../models/drivers.model";
import { imageUrl } from "./images";
import { pickText, requestLanguage } from "./locale";
import { toRefundView } from "./payments";
import { addDays, cairoTime, todayInCairo } from "./pricing";

const photos = (req: Request, car: Car) =>
  car.photoIds.map((imageId) => ({ imageId, url: imageUrl(req, imageId) }));

const cover = (req: Request, car?: Car) =>
  car?.photoIds[0] ? imageUrl(req, car.photoIds[0]) : null;

const byId = <T extends { id?: string }>(items: T[]) =>
  new Map(items.map((item) => [item.id!, item]));

// What guests see: never the plate.
export const toGuestCars = async (req: Request, cars: Car[]) => {
  const lang = requestLanguage(req);
  const types = byId(
    await CarTypesModel.find({ _id: { $in: cars.map((c) => c.typeId) } }),
  );
  return cars.map((car) => ({
    _id: car._id,
    name: pickText(car.name, lang),
    description: pickText(car.description, lang),
    color: pickText(car.color, lang),
    type: {
      _id: car.typeId,
      name: pickText(types.get(String(car.typeId))?.name, lang),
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
  return { $gte: cairoTime(first, "00:00"), $lt: cairoTime(next, "00:00") };
};

const countThisMonth = async (field: "carId" | "driverId") => {
  const counts = await CarBookingsModel.aggregate<{
    _id: unknown;
    count: number;
  }>([
    { $match: { status: "confirmed", pickUpAt: thisMonth() } },
    { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  ]);
  return new Map(counts.map(({ _id, count }) => [String(_id), count]));
};

const onTheRoad = () => {
  const now = new Date();
  return CarBookingsModel.find({
    status: "confirmed",
    pickUpAt: { $lte: now },
    dropOffAt: { $gt: now },
  });
};

export const toStaffCars = async (req: Request, cars: Car[]) => {
  const [counts, current] = await Promise.all([
    countThisMonth("carId"),
    onTheRoad(),
  ]);
  const out = new Set(current.map(({ carId }) => String(carId)));
  return cars.map((car) => ({
    ...car.toObject(),
    photos: photos(req, car),
    withGuestNow: out.has(car.id),
    bookingsThisMonth: counts.get(car.id) ?? 0,
  }));
};

export const toStaffDrivers = async (drivers: Driver[]) => {
  const [counts, current] = await Promise.all([
    countThisMonth("driverId"),
    onTheRoad(),
  ]);
  const out = new Set(current.map(({ driverId }) => String(driverId)));
  return drivers.map((driver) => ({
    ...driver.toObject(),
    tripsThisMonth: counts.get(driver.id) ?? 0,
    status: out.has(driver.id)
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

const summary = (req: Request, booking: CarBooking, car?: Car) => {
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
    refunds: booking.refunds.map(toRefundView),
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
  const [cars, drivers] = await Promise.all([
    CarsModel.find({ _id: { $in: bookings.map((b) => b.carId) } }),
    DriversModel.find({ _id: { $in: bookings.map((b) => b.driverId) } }),
  ]);
  return { cars: byId(cars), drivers: byId(drivers) };
};

export const toGuestCarBookings = async (
  req: Request,
  bookings: CarBooking[],
) => {
  const { cars, drivers } = await loadRelated(bookings);
  const { driverDetailsHours } = await getRules();
  const now = new Date();
  return bookings.map((booking) => {
    const automatic = booking.sendDetailsAutomatically
      ? new Date(booking.pickUpAt.getTime() - driverDetailsHours * 3_600_000)
      : null;
    const visible =
      booking.status === "confirmed" &&
      (!!booking.detailsSentAt || (!!automatic && automatic <= now));
    const driver = visible ? drivers.get(String(booking.driverId)) : null;
    return {
      ...summary(req, booking, cars.get(String(booking.carId))),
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
  const [{ cars, drivers }, linked] = await Promise.all([
    loadRelated(bookings),
    BookingsModel.find({
      _id: { $in: bookings.map((b) => b.apartmentBookingId) },
    }),
  ]);
  const apartmentBookings = byId(linked);
  return bookings.map((booking) => {
    const driver = drivers.get(String(booking.driverId));
    return {
      ...summary(req, booking, cars.get(String(booking.carId))),
      stage: stage(booking),
      source: booking.source,
      guestId: booking.guestId ?? null,
      guestName: booking.guestName,
      guestPhone: booking.guestPhone,
      guestEmail: booking.guestEmail,
      apartmentBooking: booking.apartmentBookingId
        ? {
            _id: booking.apartmentBookingId,
            number: apartmentBookings.get(String(booking.apartmentBookingId))
              ?.number,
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
