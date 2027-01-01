import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { change, count, find, findById, findOne, update } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import { getRules } from "../models/bookingRules.model";
import BookingsTable, { Booking, activity } from "../models/bookings.model";
import { day } from "../utils/apartmentInput";
import {
  approveChange,
  arrivalTime,
  cancelBooking,
  cancellationTerms,
  closeDateChanges,
  createBooking,
  departureTime,
  expireUnpaid,
  openChange,
  planChange,
} from "../utils/bookings";
import {
  guideAvailableAt,
  toBookingList,
  waitsForId,
  toChangeView,
  toGuestBooking,
} from "../utils/bookingViews";
import { HttpError } from "../utils/httpError";
import { pickDetail, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";
import { todayInCairo } from "../utils/pricing";
import { checkGuests } from "../utils/stayRules";

// Stops one account from holding many apartments without paying.
const MAX_UNPAID_BOOKINGS = 3;

const people = {
  adults: z.number().int().min(1).max(50),
  children: z.number().int().min(0).max(50).default(0),
};
const reason = z.string().trim().max(500).optional();

export const changeBody = z.discriminatedUnion("type", [
  z.object({ type: z.literal("extend"), checkOut: day }),
  z.object({ type: z.literal("dates"), checkIn: day, checkOut: day }),
]);

const findMine = async (req: Request) => {
  await expireUnpaid();
  const id = objectId.safeParse(req.params.id);
  const booking = id.success
    ? await findOne(BookingsTable, { _id: id.data, guestId: req.guest!._id })
    : null;
  if (!booking) throw new HttpError(404, "Booking not found");
  return booking;
};

export const createBookingBody = z.object({
  apartmentId: objectId,
  checkIn: day,
  checkOut: day,
  ...people,
});

// Create Booking Controller (holds the dates until the payment time ends)
export const createBookingController = async (req: Request, res: Response) => {
  const input = createBookingBody.parse(req.body);
  const guest = req.guest!;
  if (!guest.fullName) {
    throw new HttpError(409, "Complete your profile before booking");
  }
  await expireUnpaid();
  const unpaid = await count(BookingsTable, {
    guestId: guest._id,
    status: "awaiting_payment",
  });
  if (unpaid >= MAX_UNPAID_BOOKINGS) {
    throw new HttpError(409, "Pay for or cancel your other bookings first");
  }
  const { apartmentId, ...stay } = input;
  const apartment = await findOne(ApartmentsTable, {
    _id: apartmentId,
    visible: true,
  });
  if (!apartment) throw new HttpError(404, "Apartment not found");
  const booking = await createBooking(
    apartment,
    {
      source: "app",
      guestId: guest._id,
      guestName: guest.fullName,
      guestPhone: guest.phone,
      guestEmail: guest.email,
    },
    stay,
  );
  res.status(201).json(await toGuestBooking(req, booking));
};

export const getMyBookingsQuery = z.object({
  tab: z.enum(["upcoming", "past", "cancelled"]).default("upcoming"),
});

// Get My Bookings Controller
export const getMyBookingsController = async (req: Request, res: Response) => {
  const { tab } = getMyBookingsQuery.parse(req.query);
  await expireUnpaid();
  const today = todayInCairo();
  const filters = {
    upcoming: and(
      inArray(BookingsTable.status, ["awaiting_payment", "confirmed"]),
      gte(BookingsTable.checkOut, today),
    ),
    past: and(
      eq(BookingsTable.status, "confirmed"),
      lt(BookingsTable.checkOut, today),
    ),
    cancelled: eq(BookingsTable.status, "cancelled"),
  };
  const bookings = await find(
    BookingsTable,
    [{ guestId: req.guest!._id }, filters[tab]],
    {
      orderBy: [
        (tab === "upcoming" ? asc : desc)(BookingsTable.checkIn),
        asc(BookingsTable._id),
      ],
    },
  );
  res.json(await toBookingList(req, bookings));
};

// Get My Booking Controller
export const getMyBookingController = async (req: Request, res: Response) => {
  res.json(await toGuestBooking(req, await findMine(req)));
};

// Get Check-in Guide Controller
export const getGuideController = async (req: Request, res: Response) => {
  const booking = await findMine(req);
  const apartment = await findById(ApartmentsTable, booking.apartmentId);
  if (
    booking.status !== "confirmed" ||
    !apartment ||
    apartment.checkInGuide?.enabled === false
  ) {
    throw new HttpError(404, "There is no check-in guide for this booking");
  }
  const availableAt = await guideAvailableAt(booking, apartment);
  if (new Date() < availableAt) {
    throw new HttpError(409, "The check-in guide isn't ready yet", {
      availableAt,
    });
  }
  if (new Date() > departureTime(booking)) {
    throw new HttpError(410, "This stay has ended");
  }
  if (await waitsForId(booking)) {
    throw new HttpError(409, "Your ID must be accepted first", {
      idRequired: true,
    });
  }
  await update(
    BookingsTable,
    { _id: booking._id },
    { guideOpenedAt: new Date() },
  );
  const lang = requestLanguage(req);
  const text = pickDetail(apartment.details, lang);
  res.json({
    number: booking.number,
    doorCode: booking.doorCode,
    validFrom: arrivalTime(booking),
    validUntil: departureTime(booking),
    address: text?.address,
    latitude: apartment.latitude,
    longitude: apartment.longitude,
    wifiName: apartment.checkInGuide?.wifiName,
    wifiPassword: apartment.checkInGuide?.wifiPassword,
    checkInTime: booking.checkInTime,
    checkOutTime: booking.checkOutTime,
  });
};

const checkCanCancel = (booking: Booking) => {
  if (!["awaiting_payment", "confirmed"].includes(booking.status)) {
    throw new HttpError(409, "This booking can't be cancelled");
  }
  if (new Date() >= arrivalTime(booking)) {
    throw new HttpError(409, "This stay has started. Please contact us");
  }
};

// Preview My Cancellation Controller
export const getCancellationController = async (
  req: Request,
  res: Response,
) => {
  const booking = await findMine(req);
  checkCanCancel(booking);
  res.json(await cancellationTerms(booking));
};

export const cancelMyBookingBody = z.object({ reason });

// Cancel My Booking Controller
export const cancelMyBookingController = async (
  req: Request,
  res: Response,
) => {
  const body = cancelMyBookingBody.parse(req.body ?? {});
  const booking = await findMine(req);
  checkCanCancel(booking);
  const terms = await cancellationTerms(booking);
  const immediate =
    booking.status === "awaiting_payment" || (terms.free && terms.autoRefund);
  if (immediate) {
    const cancelled = await cancelBooking(booking, {
      reason: body.reason,
      fee: terms.cancellationFee,
    });
    return res.json({
      cancelled: true,
      booking: await toGuestBooking(req, cancelled),
    });
  }
  await closeDateChanges(booking);
  await openChange(booking, {
    type: "cancel",
    reason: body.reason,
    // The terms at the moment the guest asked, however long approval takes.
    difference: -terms.refundAmount,
  });
  return res.status(202).json({
    cancelled: false,
    booking: await toGuestBooking(req, await findMine(req)),
  });
};

// Preview a Change Controller
export const previewChangeController = async (req: Request, res: Response) => {
  const booking = await findMine(req);
  const plan = await planChange(booking, changeBody.parse(req.body), false);
  res.json({ ...plan, currentTotal: booking.total });
};

// Request a Change Controller
export const requestChangeController = async (req: Request, res: Response) => {
  const input = changeBody.parse(req.body);
  const booking = await findMine(req);
  const { total: _total, ...plan } = await planChange(booking, input, false);
  let request = await openChange(booking, { type: input.type, ...plan });
  if (input.type === "extend" && (await getRules()).autoApproveExtensions) {
    // If the dates aren't free, the request stays for staff to answer.
    request = await approveChange(request).catch((err) => {
      if (err instanceof HttpError && err.status === 409) return request;
      throw err;
    });
  }
  res.status(201).json(toChangeView(request));
};

export const updateMyGuestsBody = z.object(people);

// Change My Guests Controller
export const updateMyGuestsController = async (req: Request, res: Response) => {
  const input = updateMyGuestsBody.parse(req.body);
  const booking = await findMine(req);
  if (
    !["awaiting_payment", "confirmed"].includes(booking.status) ||
    new Date() >= departureTime(booking)
  ) {
    throw new HttpError(409, "This booking can't be changed");
  }
  const apartment = await findById(ApartmentsTable, booking.apartmentId);
  if (!apartment) throw new HttpError(404, "Apartment not found");
  checkGuests(apartment, input.adults + input.children);
  await change(BookingsTable, { _id: booking._id }, (current) => ({
    ...input,
    activity: [...current.activity, activity("guests_changed")],
  }));
  res.json(await toGuestBooking(req, await findMine(req)));
};
