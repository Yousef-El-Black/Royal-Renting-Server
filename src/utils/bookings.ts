import { randomInt } from "crypto";
import { Types } from "mongoose";
import ApartmentsModel, { Apartment } from "../models/apartments.model";
import { BookingRules, getRules } from "../models/bookingRules.model";
import BookingsModel, { Booking } from "../models/bookings.model";
import ChangeRequestsModel, {
  ChangeRequest,
} from "../models/changeRequests.model";
import { nextNumber } from "../models/counters.model";
import { HttpError } from "./httpError";
import { finishKeeping, keepNights, releaseNights, takeNights } from "./nights";
import { formatMoment, formatMoney } from "./format";
import { notifyStay } from "./notifications";
import { Payment, newPayment, newRefund } from "./payments";
import { cairoTime, priceStay } from "./pricing";
import { checkStay } from "./stayRules";
import { pickDetail } from "./locale";

type Guest = {
  source: "app" | "staff";
  guestId?: Types.ObjectId;
  guestName: string;
  guestPhone: string;
  guestEmail: string;
};
type Stay = {
  checkIn: string;
  checkOut: string;
  adults: number;
  children: number;
};

const HOUR_MS = 60 * 60 * 1000;
const holdUntil = (rules: BookingRules) =>
  new Date(Date.now() + rules.paymentMinutes * 60_000);

export const arrivalTime = (booking: Booking) =>
  cairoTime(booking.checkIn, booking.checkInTime);
export const departureTime = (booking: Booking) =>
  cairoTime(booking.checkOut, booking.checkOutTime);

// Closes unpaid bookings and changes whose time ran out. Their nights free
// themselves, so this only keeps the lists right.
export const expireUnpaid = async () => {
  const late = {
    status: "awaiting_payment" as const,
    holdExpiresAt: { $lte: new Date() },
  };
  await Promise.all([
    BookingsModel.updateMany(late, {
      $set: { status: "expired" },
      $push: { activity: { type: "expired", at: new Date() } },
    }),
    ChangeRequestsModel.updateMany(late, {
      $set: { status: "expired" },
      $unset: { open: 1 },
    }),
  ]);
};

export const createBooking = async (
  apartment: Apartment,
  guest: Guest,
  stay: Stay,
  staffName?: string,
) => {
  const rules = await getRules();
  checkStay(
    apartment,
    rules,
    { ...stay, guests: stay.adults + stay.children },
    { byStaff: guest.source === "staff" },
  );
  const { nights, total } = priceStay(apartment, stay.checkIn, stay.checkOut);
  const title = (lang: string) =>
    pickDetail(apartment.details, lang)?.title ?? "";
  const holdExpiresAt = holdUntil(rules);
  const _id = new Types.ObjectId();

  await takeNights(
    apartment._id,
    nights.map(({ date }) => date),
    _id,
    holdExpiresAt,
  );
  try {
    return await BookingsModel.create({
      _id,
      number: `RR-${await nextNumber("bookings")}`,
      ...guest,
      ...stay,
      apartmentId: apartment._id,
      apartmentTitle: Object.fromEntries(
        ["ar", "en", ...apartment.details.map(({ lang }) => lang)].map(
          (lang) => [lang, title(lang)],
        ),
      ),
      checkInTime: apartment.checkInGuide?.checkInTime ?? rules.checkInTime,
      checkOutTime: apartment.checkInGuide?.checkOutTime ?? rules.checkOutTime,
      nights,
      serviceFee: rules.serviceFee,
      total: total + rules.serviceFee,
      holdExpiresAt,
      activity: [{ type: "created", staffName }],
    });
  } catch (err) {
    await releaseNights(_id);
    throw err;
  }
};

const notifyPayment = (booking: Booking, amount: number, event = "") =>
  notifyStay("payment_received", booking, {
    event,
    values: (language) => ({ Amount: formatMoney(amount, language) }),
  });

export const newDoorCode = (oldCode?: string | null): string => {
  const code = randomInt(10_000).toString().padStart(4, "0");
  return code === oldCode ? newDoorCode(oldCode) : code;
};

// Called when the money arrives. Safe to call twice for the same booking.
export const confirmBooking = async (
  bookingId: Types.ObjectId,
  payment: Payment,
  staffName?: string,
) => {
  const booking = await BookingsModel.findById(bookingId);
  if (!booking) throw new HttpError(404, "Booking not found");
  if (booking.status === "confirmed") return booking;
  if (booking.status === "cancelled") {
    throw new HttpError(409, "This booking was cancelled");
  }
  const previous = await BookingsModel.findOne({
    apartmentId: booking.apartmentId,
    doorCode: { $exists: true },
  }).sort({ checkOut: -1 });
  await keepNights(
    booking.apartmentId,
    booking.nights.map(({ date }) => date),
    booking._id,
  );
  const received = await newPayment(payment, staffName);
  const confirmed = await BookingsModel.findOneAndUpdate(
    { _id: booking._id, status: { $in: ["awaiting_payment", "expired"] } },
    {
      $set: {
        status: "confirmed",
        amountPaid: payment.amount,
        paymentMethod: payment.method,
        doorCode: newDoorCode(previous?.doorCode),
      },
      $unset: { holdExpiresAt: 1 },
      $push: {
        payments: received,
        activity: {
          $each: [
            { type: "payment_received", at: new Date(), staffName },
            { type: "confirmed", at: new Date() },
          ],
        },
      },
    },
    { returnDocument: "after" },
  );
  if (confirmed) {
    await finishKeeping(booking._id);
    await notifyStay("booking_confirmed", confirmed);
    await notifyPayment(confirmed, payment.amount);
    return confirmed;
  }
  const current = await BookingsModel.findById(bookingId);
  if (current?.status === "confirmed") return current;
  await releaseNights(booking._id);
  throw new HttpError(409, "This booking was cancelled");
};

export const cancellationTerms = async (booking: Booking) => {
  const rules = await getRules();
  const deadline = new Date(
    arrivalTime(booking).getTime() - rules.freeCancelHours * HOUR_MS,
  );
  const free = new Date() <= deadline;
  const charge = booking.nights
    .slice(0, rules.lateCancelNights)
    .reduce((sum, { price }) => sum + price, 0);
  const paid = booking.amountPaid;
  const fee = free ? 0 : Math.min(charge, paid);
  return {
    free,
    freeUntil: deadline,
    amountPaid: paid,
    cancellationFee: fee,
    refundAmount: paid - fee,
    autoRefund: rules.autoRefund,
  };
};

// Cancelling replaces a change of dates that is still open.
export const closeDateChanges = async (booking: Booking) => {
  const open = await ChangeRequestsModel.find({
    bookingId: booking._id,
    open: true,
    type: { $ne: "cancel" },
  });
  for (const request of open) {
    request.set({ status: "expired", open: undefined });
    await request.save();
    await releaseNights(request._id);
  }
};

export const cancelBooking = async (
  booking: Booking,
  {
    reason,
    fee,
    staffName,
  }: { reason?: string; fee: number; staffName?: string },
) => {
  const refund = booking.amountPaid - fee;
  const refunds = refund > 0 ? [await newRefund(refund)] : [];
  const cancelled = await BookingsModel.findOneAndUpdate(
    // The amounts were worked out from this state, so it must not have changed.
    {
      _id: booking._id,
      status: booking.status,
      amountPaid: booking.amountPaid,
    },
    {
      $set: {
        status: "cancelled",
        cancelledAt: new Date(),
        cancelReason: reason,
        cancellationFee: fee,
      },
      $unset: { holdExpiresAt: 1, doorCode: 1 },
      $push: {
        activity: { type: "cancelled", at: new Date(), staffName },
        refunds: { $each: refunds },
      },
    },
    { returnDocument: "after" },
  );
  if (!cancelled) {
    throw new HttpError(409, "The booking has just changed. Please try again");
  }
  await releaseNights(booking._id);
  await closeDateChanges(booking);
  // Leaving an unpaid booking needs no message.
  if (booking.amountPaid > 0) {
    await notifyStay("booking_cancelled", cancelled, {
      values: (language) => ({ Amount: formatMoney(refund, language) }),
    });
  }
  return cancelled;
};

type NewDates = {
  type: "extend" | "dates";
  checkIn?: string;
  checkOut: string;
};

// Works out new dates and what they cost. Nights already booked keep their price.
export const planChange = async (
  booking: Booking,
  input: NewDates,
  byStaff: boolean,
) => {
  if (booking.status !== "confirmed") {
    throw new HttpError(409, "Only confirmed bookings can be changed");
  }
  const [rules, apartment] = await Promise.all([
    getRules(),
    ApartmentsModel.findById(booking.apartmentId),
  ]);
  if (!apartment) throw new HttpError(404, "Apartment not found");
  const now = new Date();
  const checkIn =
    input.type === "extend"
      ? booking.checkIn
      : (input.checkIn ?? booking.checkIn);
  const { checkOut } = input;

  if (now >= departureTime(booking)) {
    throw new HttpError(409, "This stay has ended");
  }
  if (input.type === "extend" && checkOut <= booking.checkOut) {
    throw new HttpError(400, "Choose a later check-out date");
  }
  if (checkIn === booking.checkIn && checkOut === booking.checkOut) {
    throw new HttpError(400, "These are the current dates");
  }
  if (!byStaff) {
    const deadline =
      input.type === "extend"
        ? cairoTime(booking.checkOut, rules.extendUntilTime)
        : new Date(
            arrivalTime(booking).getTime() - rules.changeHours * HOUR_MS,
          );
    if (now > deadline) {
      throw new HttpError(409, "It's too late to make this change", {
        deadline,
      });
    }
  }
  checkStay(
    apartment,
    rules,
    { checkIn, checkOut, guests: booking.adults + booking.children },
    { byStaff, started: checkIn === booking.checkIn },
  );
  const booked = new Map(booking.nights.map((n) => [n.date, n.price]));
  const nights = priceStay(apartment, checkIn, checkOut).nights.map(
    (night) => ({
      ...night,
      price: booked.get(night.date) ?? night.price,
    }),
  );
  const total =
    nights.reduce((sum, { price }) => sum + price, 0) + booking.serviceFee;
  return {
    checkIn,
    checkOut,
    nights,
    total,
    difference: total - booking.total,
  };
};

const extraNights = (booking: Booking, request: ChangeRequest) => {
  const booked = new Set(booking.nights.map(({ date }) => date));
  return request.nights.map(({ date }) => date).filter((d) => !booked.has(d));
};

export const openChange = async (
  booking: Booking,
  fields: Pick<ChangeRequest, "type"> & {
    checkIn?: string;
    checkOut?: string;
    nights?: { date: string; price: number }[];
    difference: number;
    reason?: string;
  },
) => {
  try {
    const request = await ChangeRequestsModel.create({
      ...fields,
      bookingId: booking._id,
      open: true,
    });
    await BookingsModel.updateOne(
      { _id: booking._id },
      {
        $push: {
          activity: { type: `${fields.type}_requested`, at: new Date() },
        },
      },
    );
    return request;
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    throw new HttpError(409, "This booking already has an open request");
  }
};

// Applies a change of dates once nothing is left to pay.
export const applyChange = async (
  request: ChangeRequest,
  payment: Payment,
  staffName?: string,
) => {
  const booking = await BookingsModel.findById(request.bookingId);
  if (!booking) throw new HttpError(404, "Booking not found");
  if (booking.appliedChangeIds.some((id) => id.equals(request._id))) {
    return booking;
  }
  if (booking.status !== "confirmed") {
    throw new HttpError(409, "This booking is no longer confirmed");
  }
  const nights = request.nights.map(({ date }) => date);
  await keepNights(booking.apartmentId, nights, booking._id, request._id);
  const refund = Math.max(0, -request.difference);
  const payments =
    payment.amount > 0
      ? [
          await newPayment(
            { ...payment, method: payment.method ?? booking.paymentMethod },
            staffName,
          ),
        ]
      : [];
  const refunds = refund > 0 ? [await newRefund(refund)] : [];
  const updated = await BookingsModel.findOneAndUpdate(
    {
      _id: booking._id,
      status: "confirmed",
      appliedChangeIds: { $ne: request._id },
    },
    {
      $set: {
        checkIn: request.checkIn,
        checkOut: request.checkOut,
        nights: request.nights,
      },
      $inc: {
        total: request.difference,
        // A refund lowers what was paid, so a later one can't return it twice.
        amountPaid: payment.amount - refund,
      },
      $push: {
        appliedChangeIds: request._id,
        payments: { $each: payments },
        activity: {
          type: `${request.type}_applied`,
          at: new Date(),
          staffName,
        },
        refunds: { $each: refunds },
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) {
    const current = await BookingsModel.findById(booking._id);
    if (current?.status === "confirmed") return current;
    await releaseNights(booking._id);
    throw new HttpError(409, "This booking is no longer confirmed");
  }
  await finishKeeping(booking._id);
  await releaseNights(booking._id, nights);
  await ChangeRequestsModel.updateOne(
    { _id: request._id },
    { $set: { status: "applied" }, $unset: { open: 1, holdExpiresAt: 1 } },
  );
  await notifyStay("change_applied", updated, { event: request.id });
  if (payment.amount > 0) {
    await notifyPayment(updated, payment.amount, request.id);
  }
  return updated;
};

// Holds the new nights, then waits for the difference or applies at once.
export const approveChange = async (
  request: ChangeRequest,
  staffName?: string,
) => {
  const booking = await BookingsModel.findById(request.bookingId);
  if (!booking || booking.status !== "confirmed") {
    throw new HttpError(409, "This booking is no longer confirmed");
  }
  const holdExpiresAt = holdUntil(await getRules());
  await takeNights(
    booking.apartmentId,
    extraNights(booking, request),
    request._id,
    holdExpiresAt,
  );
  const approved = await ChangeRequestsModel.findOneAndUpdate(
    { _id: request._id, status: "pending" },
    {
      $set: {
        status: "awaiting_payment",
        decidedBy: staffName,
        decidedAt: new Date(),
        holdExpiresAt,
      },
    },
    { returnDocument: "after" },
  );
  if (!approved) {
    // Declined or expired a moment ago, so its nights must not stay taken.
    const current = await ChangeRequestsModel.findById(request._id);
    if (current && !current.open) await releaseNights(request._id);
    throw new HttpError(409, "This request was already decided");
  }
  if (approved.difference <= 0) {
    await applyChange(approved, { amount: 0 }, staffName);
    return (await ChangeRequestsModel.findById(approved._id))!;
  }
  await notifyStay("change_to_pay", booking, {
    event: approved.id,
    values: (language) => ({
      Amount: formatMoney(approved.difference, language),
      "Pay until": formatMoment(holdExpiresAt, language),
    }),
  });
  return approved;
};
