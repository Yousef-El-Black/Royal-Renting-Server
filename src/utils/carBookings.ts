import { lte } from "drizzle-orm";
import { newId } from "../db/columns";
import {
  appended,
  change,
  create,
  find,
  findById,
  findOne,
  update,
} from "../db/queries";
import AreasTable from "../models/areas.model";
import ApartmentsTable from "../models/apartments.model";
import { BookingRules, getRules } from "../models/bookingRules.model";
import BookingsTable, { Booking, activity } from "../models/bookings.model";
import CarBookingsTable, { CarBooking } from "../models/carBookings.model";
import { Car } from "../models/cars.model";
import { nextNumber } from "../models/counters.model";
import { Driver } from "../models/drivers.model";
import { departureTime } from "./bookings";
import { LocalTime, PlaceInput } from "./carInput";
import { HttpError } from "./httpError";
import { formatMoney } from "./format";
import { notifyRental } from "./notifications";
import { Payment, addPayment, addRefund } from "./payments";
import { addDays, cairoDay, todayInCairo } from "./pricing";
import { release, reserve } from "./schedules";
import { pickText } from "./locale";

type Service = CarBooking["service"];
type Times = { pickUp: LocalTime; dropOff: LocalTime };
type Guest = {
  source: "app" | "staff";
  guestId?: string;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
};

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const CAR_BUSY = "The car isn't free at this time";
const DRIVER_BUSY = "The driver has another trip at this time";

const period = (booking: Pick<CarBooking, "pickUpAt" | "dropOffAt">) => ({
  from: booking.pickUpAt,
  to: booking.dropOffAt,
});

// Closing at "00:00" means midnight, so the hours can pass the end of the day.
const isOpen = (time: string, { carHoursFrom, carHoursTo }: BookingRules) =>
  carHoursFrom <= carHoursTo
    ? time >= carHoursFrom && time <= carHoursTo
    : time >= carHoursFrom || time <= carHoursTo;

// Works from the clock in Cairo, so a change to summer time adds no extra day.
const countDays = ({ pickUp, dropOff }: Times) =>
  Math.ceil(
    (Date.parse(`${dropOff.day}T${dropOff.time}Z`) -
      Date.parse(`${pickUp.day}T${pickUp.time}Z`)) /
      DAY_MS,
  );

export const priceRental = (
  car: Car,
  rules: BookingRules,
  {
    service,
    airport,
    ...times
  }: Times & { service: Service; airport: boolean },
  { byStaff = false } = {},
) => {
  const { pickUp, dropOff } = times;
  const dayPrice =
    service === "with_driver" ? car.priceWithDriver : car.priceSelfDrive;
  if (!dayPrice) {
    throw new HttpError(409, "This car isn't offered with this service");
  }
  if (dropOff.at <= pickUp.at) {
    throw new HttpError(400, "Drop-off must be after pick-up");
  }
  const days = countDays(times);
  if (days > 365) throw new HttpError(400, "The rental is too long");
  if (pickUp.at < new Date()) {
    throw new HttpError(400, "Pick-up is in the past");
  }
  // Staff may agree on other hours and shorter rentals with a guest.
  if (!byStaff) {
    if (days < rules.carMinDays) {
      throw new HttpError(400, "The rental is shorter than the minimum", {
        minDays: rules.carMinDays,
      });
    }
    if (pickUp.day > addDays(todayInCairo(), rules.maxDaysAhead)) {
      throw new HttpError(400, "Pick-up is too far ahead");
    }
    if (!isOpen(pickUp.time, rules) || !isOpen(dropOff.time, rules)) {
      throw new HttpError(400, "Choose a time within the pick-up hours", {
        from: rules.carHoursFrom,
        to: rules.carHoursTo,
      });
    }
  }
  const airportFee = airport ? rules.airportFee : 0;
  const subtotal = days * dayPrice;
  return { days, dayPrice, subtotal, airportFee, total: subtotal + airportFee };
};

const findApartmentBooking = async (id: string, guestId?: string) => {
  const booking = await findOne(BookingsTable, {
    _id: id,
    status: "confirmed",
    ...(guestId && { guestId }),
  });
  if (!booking || departureTime(booking) < new Date()) {
    throw new HttpError(400, "Choose a confirmed apartment booking");
  }
  return booking;
};

const apartmentText = async (booking: Booking) => {
  const apartment = await findById(ApartmentsTable, booking.apartmentId);
  const area = await findById(AreasTable, apartment?.areaId);
  const text = (lang: string) =>
    [pickText(booking.apartmentTitle, lang), pickText(area?.name, lang)]
      .filter(Boolean)
      .join(" · ");
  return Object.fromEntries(
    ["ar", "en", ...Object.keys(booking.apartmentTitle ?? {})].map((lang) => [
      lang,
      text(lang),
    ]),
  );
};

export const expireUnpaidCars = async () => {
  const late = await find(CarBookingsTable, [
    { status: "awaiting_payment" },
    lte(CarBookingsTable.holdExpiresAt, new Date()),
  ]);
  if (!late.length) return;
  await update(
    CarBookingsTable,
    { _id: late.map(({ _id }) => _id), status: "awaiting_payment" },
    {
      status: "expired",
      activity: appended(CarBookingsTable.activity, activity("expired")),
    },
  );
};

export const createCarBooking = async (
  car: Car,
  guest: Guest,
  rental: Times & {
    service: Service;
    from: PlaceInput;
    to: PlaceInput;
    apartmentBookingId?: string;
  },
  staffName?: string,
) => {
  const rules = await getRules();
  const { service, pickUp, dropOff, from, to, apartmentBookingId } = rental;
  const { days, dayPrice, airportFee, total } = priceRental(
    car,
    rules,
    {
      service,
      pickUp,
      dropOff,
      airport: from.type === "airport" || to.type === "airport",
    },
    { byStaff: guest.source === "staff" },
  );
  const linked = apartmentBookingId
    ? await findApartmentBooking(apartmentBookingId, guest.guestId)
    : null;
  const linkedText = linked && (await apartmentText(linked));
  const toPlace = (place: PlaceInput) => {
    if (place.type !== "apartment") {
      return { type: place.type, text: { ar: place.text, en: place.text } };
    }
    if (!linkedText) {
      throw new HttpError(400, "Link an apartment booking to use its address");
    }
    return { type: place.type, text: linkedText };
  };
  const booking = {
    _id: newId(),
    ...guest,
    carId: car._id,
    carName: car.name,
    plate: car.plate,
    service,
    apartmentBookingId: linked?._id,
    pickUpAt: pickUp.at,
    dropOffAt: dropOff.at,
    from: toPlace(from),
    to: toPlace(to),
    days,
    dayPrice,
    airportFee,
    total,
    holdExpiresAt: new Date(Date.now() + rules.paymentMinutes * 60_000),
    activity: [activity("created", staffName)],
  };
  await reserve(
    car._id,
    booking._id,
    period(booking),
    CAR_BUSY,
    booking.holdExpiresAt,
  );
  try {
    const number = `RC-${await nextNumber("carBookings")}`;
    return await create(CarBookingsTable, { ...booking, number });
  } catch (err) {
    await release(car._id, booking._id);
    throw err;
  }
};

// Called when the money arrives. Safe to call twice for the same booking.
export const confirmCarBooking = async (
  bookingId: string,
  payment: Payment,
  staffName?: string,
) => {
  const booking = await findById(CarBookingsTable, bookingId);
  if (!booking) throw new HttpError(404, "Booking not found");
  if (booking.status === "cancelled") {
    throw new HttpError(409, "This booking was cancelled");
  }
  if (booking.status === "confirmed") return booking;
  // Held for a few minutes first, so a crash here can't block the car for good.
  await reserve(
    booking.carId,
    booking._id,
    period(booking),
    CAR_BUSY,
    new Date(Date.now() + 5 * 60_000),
  );
  const confirmed = await change(
    CarBookingsTable,
    { _id: booking._id, status: ["awaiting_payment", "expired"] },
    async (current, tx) => {
      await addPayment(tx, "car", current._id, payment, staffName);
      return {
        status: "confirmed" as const,
        amountPaid: payment.amount,
        paymentMethod: payment.method,
        holdExpiresAt: null,
        activity: [
          ...current.activity,
          activity("payment_received", staffName),
          activity("confirmed"),
        ],
      };
    },
  );
  const current = confirmed ?? (await findById(CarBookingsTable, bookingId));
  if (current?.status !== "confirmed") {
    await release(booking.carId, booking._id);
    throw new HttpError(409, "This booking was cancelled");
  }
  await reserve(booking.carId, booking._id, period(booking), CAR_BUSY);
  await notifyRental("car_confirmed", current);
  await notifyRental("payment_received", current, {
    values: (language) => ({ Amount: formatMoney(payment.amount, language) }),
  });
  return current;
};

export const carCancellationTerms = async (booking: CarBooking) => {
  const rules = await getRules();
  const freeUntil = new Date(
    booking.pickUpAt.getTime() - rules.carFreeCancelHours * HOUR_MS,
  );
  const free = new Date() <= freeUntil;
  const charge =
    Math.min(booking.days, rules.carLateCancelDays) * booking.dayPrice;
  const fee = free ? 0 : Math.min(charge, booking.amountPaid);
  return {
    free,
    freeUntil,
    amountPaid: booking.amountPaid,
    cancellationFee: fee,
    refundAmount: booking.amountPaid - fee,
    autoRefund: rules.autoRefund,
  };
};

export const cancelCarBooking = async (
  booking: CarBooking,
  {
    reason,
    fee,
    staffName,
  }: { reason?: string; fee: number; staffName?: string },
) => {
  const refund = booking.amountPaid - fee;
  const cancelled = await change(
    CarBookingsTable,
    // The amounts were worked out from this state, so it must not have changed.
    {
      _id: booking._id,
      status: booking.status,
      amountPaid: booking.amountPaid,
    },
    async (current, tx) => {
      if (refund > 0) await addRefund(tx, "car", current, refund);
      const request = current.cancelRequest;
      return {
        status: "cancelled" as const,
        cancelledAt: new Date(),
        cancelReason: reason,
        cancellationFee: fee,
        holdExpiresAt: null,
        activity: [...current.activity, activity("cancelled", staffName)],
        ...(request?.status === "pending" && {
          cancelRequest: {
            ...request,
            status: "approved" as const,
            decidedBy: staffName,
            decidedAt: new Date().toISOString(),
          },
        }),
      };
    },
  );
  if (!cancelled) {
    throw new HttpError(409, "The booking has just changed. Please try again");
  }
  await release(cancelled.carId, cancelled._id);
  if (cancelled.driverId) await release(cancelled.driverId, cancelled._id);
  if (booking.amountPaid > 0) {
    await notifyRental("booking_cancelled", cancelled, {
      values: (language) => ({ Amount: formatMoney(refund, language) }),
    });
  }
  return cancelled;
};

export const assignDriver = async (
  booking: CarBooking,
  driver: Driver,
  details: { plate?: string; sendDetailsAutomatically: boolean },
  staffName: string,
) => {
  if (booking.service !== "with_driver") {
    throw new HttpError(409, "The guest drives this car");
  }
  if (booking.status !== "confirmed") {
    throw new HttpError(409, "This booking isn't confirmed");
  }
  if (booking.dropOffAt < new Date()) {
    throw new HttpError(409, "This rental has ended");
  }
  if (!driver.active) throw new HttpError(409, "This driver isn't active");
  if (driver.licenceValidUntil < cairoDay(booking.dropOffAt)) {
    throw new HttpError(409, "The driver's licence expires before drop-off");
  }
  const previous = booking.driverId;
  const isNew = previous !== driver._id;
  if (isNew) {
    await reserve(driver._id, booking._id, period(booking), DRIVER_BUSY);
  }
  const updated = await change(
    CarBookingsTable,
    // Fails if the booking was cancelled or given to someone else meanwhile.
    { _id: booking._id, status: "confirmed", driverId: previous },
    (current) => ({
      driverId: driver._id,
      ...details,
      // The guest hasn't seen the new driver yet.
      ...(isNew && { detailsSentAt: null }),
      activity: [...current.activity, activity("driver_assigned", staffName)],
    }),
  );
  if (!updated) {
    const current = await findById(CarBookingsTable, booking._id);
    const stillTheirs =
      current?.status === "confirmed" && current.driverId === driver._id;
    if (isNew && !stillTheirs) await release(driver._id, booking._id);
    throw new HttpError(409, "The booking has just changed. Please try again");
  }
  if (previous && isNew) await release(previous, booking._id);
  return updated;
};
