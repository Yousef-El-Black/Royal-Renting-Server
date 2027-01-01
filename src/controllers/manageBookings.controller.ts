import { Request, Response } from "express";
import { SQL, and, desc, eq, gt, gte, inArray, lt, lte, or } from "drizzle-orm";
import { z } from "zod";
import {
  change,
  contains,
  count,
  find,
  findById,
  pageOf,
  remove,
  update,
} from "../db/queries";
import { can } from "../middleware/auth";
import ApartmentsTable from "../models/apartments.model";
import BookingsTable, { Booking, activity } from "../models/bookings.model";
import ChangeRequestsTable from "../models/changeRequests.model";
import { PAYMENT_METHODS } from "../models/payments.model";
import { day } from "../utils/apartmentInput";
import {
  applyChange,
  approveChange,
  cancelBooking,
  cancellationTerms,
  confirmBooking,
  createBooking,
  expireUnpaid,
  newDoorCode,
  openChange,
  planChange,
} from "../utils/bookings";
import {
  toBookingList,
  toChangeView,
  toStaffBooking,
} from "../utils/bookingViews";
import { HttpError } from "../utils/httpError";
import { releaseNights } from "../utils/nights";
import { notifyStay } from "../utils/notifications";
import { objectId } from "../utils/objectId";
import { todayInCairo } from "../utils/pricing";
import { changeBody } from "./bookings.controller";

const PAGE_SIZE = 10;
const page = z.coerce.number().int().min(1).default(1);
const paymentMethod = z.enum(PAYMENT_METHODS);
const text = (max: number) => z.string().trim().max(max);

const findBooking = async (req: Request) => {
  await expireUnpaid();
  const id = objectId.safeParse(req.params.id);
  const booking = id.success ? await findById(BookingsTable, id.data) : null;
  if (!booking) throw new HttpError(404, "Booking not found");
  return booking;
};

const checkRefundPermission = (req: Request, booking: Booking) => {
  if (booking.amountPaid > 0 && !can(req, "refunds:approve")) {
    throw new HttpError(403, "You don't have access to approve refunds");
  }
};

export const getBookingsQuery = z.object({
  tab: z
    .enum([
      "all",
      "awaiting_payment",
      "confirmed",
      "staying",
      "completed",
      "cancelled",
    ])
    .default("all"),
  apartmentId: objectId.optional(),
  paymentMethod: paymentMethod.optional(),
  // Bookings with at least one night in this period.
  from: day.optional(),
  to: day.optional(),
  q: text(100).optional(),
  page,
});

// Get Bookings Controller
export const getBookingsController = async (req: Request, res: Response) => {
  const query = getBookingsQuery.parse(req.query);
  await expireUnpaid();
  const today = todayInCairo();
  const { status, checkIn, checkOut } = BookingsTable;
  const confirmed = eq(status, "confirmed");
  const tabs: Record<typeof query.tab, SQL | undefined> = {
    all: undefined,
    awaiting_payment: eq(status, "awaiting_payment"),
    confirmed: and(confirmed, gt(checkIn, today)),
    staying: and(confirmed, lte(checkIn, today), gte(checkOut, today)),
    completed: and(confirmed, lt(checkOut, today)),
    cancelled: inArray(status, ["cancelled", "expired"]),
  };
  const filter = [
    tabs[query.tab],
    {
      ...(query.apartmentId && { apartmentId: query.apartmentId }),
      ...(query.paymentMethod && { paymentMethod: query.paymentMethod }),
    },
    query.from ? gt(checkOut, query.from) : undefined,
    query.to ? lte(checkIn, query.to) : undefined,
    query.q
      ? or(
          contains(BookingsTable.number, query.q),
          contains(BookingsTable.guestName, query.q),
          contains(BookingsTable.guestPhone, query.q),
        )
      : undefined,
  ];
  const [bookings, total] = await Promise.all([
    find(BookingsTable, filter, {
      orderBy: [desc(BookingsTable._id)],
      ...pageOf(query.page, PAGE_SIZE),
    }),
    count(BookingsTable, filter),
  ]);
  res.json({
    total,
    page: query.page,
    pages: Math.ceil(total / PAGE_SIZE),
    bookings: await toBookingList(req, bookings, true),
  });
};

// Get Booking Controller
export const getBookingController = async (req: Request, res: Response) => {
  const booking = await findBooking(req);
  const canCancel = ["awaiting_payment", "confirmed"].includes(booking.status);
  res.json({
    ...(await toStaffBooking(req, booking)),
    cancellation: canCancel ? await cancellationTerms(booking) : null,
  });
};

export const createStaffBookingBody = z.object({
  apartmentId: objectId,
  guestName: text(100).min(2),
  guestPhone: text(30).min(5),
  guestEmail: z.union([z.literal(""), z.email()]).default(""),
  checkIn: day,
  checkOut: day,
  adults: z.number().int().min(1).max(50).default(1),
  children: z.number().int().min(0).max(50).default(0),
  // Set when the guest has already paid in full.
  paidWith: paymentMethod.optional(),
});

// New Booking Controller (for bookings by phone or WhatsApp)
export const createStaffBookingController = async (
  req: Request,
  res: Response,
) => {
  const { apartmentId, guestName, guestPhone, guestEmail, paidWith, ...stay } =
    createStaffBookingBody.parse(req.body);
  const apartment = await findById(ApartmentsTable, apartmentId);
  if (!apartment) throw new HttpError(404, "Apartment not found");
  const staffName = req.staff!.name;
  let booking = await createBooking(
    apartment,
    { source: "staff", guestName, guestPhone, guestEmail },
    stay,
    staffName,
  );
  if (paidWith) {
    booking = await confirmBooking(
      booking._id,
      { amount: booking.total, method: paidWith },
      staffName,
    );
  }
  res.status(201).json(await toStaffBooking(req, booking));
};

export const confirmPaymentBody = z.object({ method: paymentMethod });

// Record Payment Controller (cash, transfer or any payment outside Paymob)
export const confirmPaymentController = async (req: Request, res: Response) => {
  const { method } = confirmPaymentBody.parse(req.body);
  const booking = await findBooking(req);
  if (booking.status === "confirmed") {
    throw new HttpError(409, "This booking is already paid");
  }
  const confirmed = await confirmBooking(
    booking._id,
    { amount: booking.total, method },
    req.staff!.name,
  );
  res.json(await toStaffBooking(req, confirmed));
};

export const cancelBookingBody = z.object({
  reason: text(500).optional(),
  // Leave it out to charge what the cancellation policy says.
  fee: z.number().int().min(0).optional(),
});

// Cancel Booking Controller
export const cancelBookingController = async (req: Request, res: Response) => {
  const body = cancelBookingBody.parse(req.body ?? {});
  const booking = await findBooking(req);
  if (!["awaiting_payment", "confirmed"].includes(booking.status)) {
    throw new HttpError(409, "This booking can't be cancelled");
  }
  checkRefundPermission(req, booking);
  const terms = await cancellationTerms(booking);
  const fee = body.fee ?? terms.cancellationFee;
  if (fee > booking.amountPaid) {
    throw new HttpError(400, "The charge is more than the guest paid");
  }
  const cancelled = await cancelBooking(booking, {
    reason: body.reason,
    fee,
    staffName: req.staff!.name,
  });
  await update(
    ChangeRequestsTable,
    { bookingId: booking._id, open: true, type: "cancel" },
    {
      status: "applied",
      open: null,
      decidedBy: req.staff!.name,
      decidedAt: new Date(),
    },
  );
  res.json(await toStaffBooking(req, cancelled));
};

// Change Dates Controller (no approval needed, but a difference is still paid)
export const changeBookingController = async (req: Request, res: Response) => {
  const input = changeBody.parse(req.body);
  const booking = await findBooking(req);
  const { total: _total, ...plan } = await planChange(booking, input, true);
  const request = await openChange(booking, { type: input.type, ...plan });
  try {
    const approved = await approveChange(request, req.staff!.name);
    res.status(201).json(toChangeView(approved));
  } catch (err) {
    await remove(ChangeRequestsTable, {
      _id: request._id,
      status: "pending",
    });
    throw err;
  }
};

export const setDoorCodeBody = z.object({
  code: z
    .string()
    .regex(/^\d{4,8}$/, "Use 4 to 8 digits")
    .optional(),
});

// Set Door Code Controller
export const setDoorCodeController = async (req: Request, res: Response) => {
  const body = setDoorCodeBody.parse(req.body ?? {});
  const booking = await findBooking(req);
  const updated = await change(
    BookingsTable,
    { _id: booking._id, status: "confirmed" },
    (current) => ({
      doorCode: body.code ?? newDoorCode(current.doorCode),
      activity: [
        ...current.activity,
        activity("door_code_changed", req.staff!.name),
      ],
    }),
  );
  if (!updated) throw new HttpError(409, "This booking isn't confirmed");
  res.json(await toStaffBooking(req, updated));
};

// Send Check-in Guide Controller (opens it to the guest before its time)
export const sendGuideController = async (req: Request, res: Response) => {
  const booking = await findBooking(req);
  const updated = await change(
    BookingsTable,
    { _id: booking._id, status: "confirmed" },
    (current) => ({
      guideSentAt: new Date(),
      activity: [...current.activity, activity("guide_sent", req.staff!.name)],
    }),
  );
  if (!updated) throw new HttpError(409, "This booking isn't confirmed");
  res.json(await toStaffBooking(req, updated));
};

const TAB_STATUSES = {
  pending: ["pending"],
  approved: ["awaiting_payment", "applied"],
  declined: ["declined", "expired"],
} as const;

export const getChangesQuery = z.object({
  tab: z.enum(["pending", "approved", "declined"]).default("pending"),
  page,
});

// Get Change Requests Controller
export const getChangesController = async (req: Request, res: Response) => {
  const query = getChangesQuery.parse(req.query);
  await expireUnpaid();
  const filter = { status: TAB_STATUSES[query.tab] };
  const [requests, total, pending] = await Promise.all([
    find(ChangeRequestsTable, filter, {
      orderBy: [desc(ChangeRequestsTable._id)],
      ...pageOf(query.page, PAGE_SIZE),
    }),
    count(ChangeRequestsTable, filter),
    count(ChangeRequestsTable, { status: "pending" }),
  ]);
  const bookings = await toBookingList(
    req,
    await find(BookingsTable, { _id: requests.map((r) => r.bookingId) }),
    true,
  );
  const byId = new Map(bookings.map((b) => [b._id, b]));
  res.json({
    pending,
    total,
    page: query.page,
    pages: Math.ceil(total / PAGE_SIZE),
    requests: requests.map((request) => ({
      ...toChangeView(request),
      booking: byId.get(request.bookingId) ?? null,
    })),
  });
};

const findChange = async (req: Request) => {
  await expireUnpaid();
  const id = objectId.safeParse(req.params.id);
  const request = id.success
    ? await findById(ChangeRequestsTable, id.data)
    : null;
  if (!request) throw new HttpError(404, "Request not found");
  const booking = await findById(BookingsTable, request.bookingId);
  if (!booking) throw new HttpError(404, "Booking not found");
  const needed =
    request.type === "cancel" ? "refunds:approve" : "bookings:manage";
  if (!can(req, needed)) {
    throw new HttpError(403, "You don't have access to this");
  }
  return { request, booking };
};

// Approve Change Request Controller
export const approveChangeController = async (req: Request, res: Response) => {
  const { request, booking } = await findChange(req);
  if (request.status !== "pending") {
    throw new HttpError(409, "This request was already decided");
  }
  const staffName = req.staff!.name;
  if (request.type !== "cancel") {
    return res.json(toChangeView(await approveChange(request, staffName)));
  }
  await cancelBooking(booking, {
    reason: request.reason ?? undefined,
    // The refund promised when the guest asked.
    fee: booking.amountPaid + request.difference,
    staffName,
  });
  const applied = await change(
    ChangeRequestsTable,
    { _id: request._id },
    {
      status: "applied",
      open: null,
      decidedBy: staffName,
      decidedAt: new Date(),
    },
  );
  return res.json(toChangeView(applied!));
};

export const declineChangeBody = z.object({
  reason: text(500).min(1, "Tell the guest why"),
});

// Decline Change Request Controller
export const declineChangeController = async (req: Request, res: Response) => {
  const { reason } = declineChangeBody.parse(req.body);
  const { request, booking } = await findChange(req);
  const declined = await change(
    ChangeRequestsTable,
    { _id: request._id, status: "pending" },
    {
      status: "declined",
      open: null,
      declineReason: reason,
      decidedBy: req.staff!.name,
      decidedAt: new Date(),
    },
  );
  if (!declined) throw new HttpError(409, "This request was already decided");
  await releaseNights(declined._id);
  await notifyStay("request_declined", booking, {
    event: declined._id,
    values: () => ({ Reason: reason }),
  });
  res.json(toChangeView(declined));
};

// Record Payment of a Change Controller
export const confirmChangePaymentController = async (
  req: Request,
  res: Response,
) => {
  const { request } = await findChange(req);
  if (request.status !== "awaiting_payment") {
    throw new HttpError(409, "This request isn't waiting for payment");
  }
  const booking = await applyChange(
    request,
    { amount: request.difference },
    req.staff!.name,
  );
  res.json(await toStaffBooking(req, booking));
};
