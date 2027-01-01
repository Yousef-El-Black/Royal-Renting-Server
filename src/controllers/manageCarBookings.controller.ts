import { Request, Response } from "express";
import {
  SQL,
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
} from "drizzle-orm";
import { z } from "zod";
import { change, contains, count, find, findById, pageOf } from "../db/queries";
import { can } from "../middleware/auth";
import { activity } from "../models/bookings.model";
import CarBookingsTable, {
  CANCEL_PENDING,
  CarBooking,
} from "../models/carBookings.model";
import CarsTable from "../models/cars.model";
import DriversTable from "../models/drivers.model";
import { PAYMENT_METHODS } from "../models/payments.model";
import {
  assignDriver,
  cancelCarBooking,
  carCancellationTerms,
  confirmCarBooking,
  createCarBooking,
  expireUnpaidCars,
} from "../utils/carBookings";
import { rentalFields } from "../utils/carInput";
import { toStaffCarBookings } from "../utils/carViews";
import { HttpError } from "../utils/httpError";
import { notifyRental } from "../utils/notifications";
import { objectId } from "../utils/objectId";
import { cairoDay } from "../utils/pricing";
import { busyIds } from "../utils/schedules";

const PAGE_SIZE = 10;
const text = (max: number) => z.string().trim().max(max);
const paymentMethod = z.enum(PAYMENT_METHODS);

const toResponse = async (req: Request, booking: CarBooking) =>
  (await toStaffCarBookings(req, [booking]))[0];

const findBooking = async (req: Request) => {
  await expireUnpaidCars();
  const id = objectId.safeParse(req.params.id);
  const booking = id.success ? await findById(CarBookingsTable, id.data) : null;
  if (!booking) throw new HttpError(404, "Booking not found");
  return booking;
};

const checkRefundPermission = (req: Request, booking: CarBooking) => {
  if (booking.amountPaid > 0 && !can(req, "refunds:approve")) {
    throw new HttpError(403, "You don't have access to approve refunds");
  }
};

export const getCarBookingsQuery = z.object({
  tab: z
    .enum([
      "all",
      "awaiting_payment",
      "needs_driver",
      "confirmed",
      "in_progress",
      "completed",
      "cancel_requested",
      "cancelled",
    ])
    .default("all"),
  q: text(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

// Get Car Bookings Controller
export const getCarBookingsController = async (req: Request, res: Response) => {
  const { tab, q, page } = getCarBookingsQuery.parse(req.query);
  await expireUnpaidCars();
  const now = new Date();
  const { status, service, driverId, pickUpAt, dropOffAt } = CarBookingsTable;
  const confirmed = eq(status, "confirmed");
  const notEnded = and(confirmed, gt(dropOffAt, now));
  const needsDriver = and(
    notEnded,
    eq(service, "with_driver"),
    isNull(driverId),
  );
  const ready = and(
    notEnded,
    or(eq(service, "self_drive"), isNotNull(driverId)),
  );
  const tabs: Record<typeof tab, SQL | undefined> = {
    all: undefined,
    awaiting_payment: eq(status, "awaiting_payment"),
    needs_driver: needsDriver,
    confirmed: and(ready, gt(pickUpAt, now)),
    in_progress: and(ready, lte(pickUpAt, now)),
    completed: and(confirmed, lte(dropOffAt, now)),
    cancel_requested: and(confirmed, CANCEL_PENDING),
    cancelled: inArray(status, ["cancelled", "expired"]),
  };
  const filter = [
    tabs[tab],
    q
      ? or(
          contains(CarBookingsTable.number, q),
          contains(CarBookingsTable.guestName, q),
          contains(CarBookingsTable.guestPhone, q),
        )
      : undefined,
  ];
  const [bookings, total, needingDriver, cancelRequests] = await Promise.all([
    find(CarBookingsTable, filter, {
      // The next trip without a driver comes first.
      orderBy: [
        tab === "needs_driver" ? asc(pickUpAt) : desc(CarBookingsTable._id),
      ],
      ...pageOf(page, PAGE_SIZE),
    }),
    count(CarBookingsTable, filter),
    count(CarBookingsTable, needsDriver),
    count(CarBookingsTable, tabs.cancel_requested),
  ]);
  res.json({
    needingDriver,
    cancelRequests,
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    bookings: await toStaffCarBookings(req, bookings),
  });
};

// Get Car Booking Controller
export const getCarBookingController = async (req: Request, res: Response) => {
  const booking = await findBooking(req);
  const canCancel = ["awaiting_payment", "confirmed"].includes(booking.status);
  res.json({
    ...(await toResponse(req, booking)),
    cancellation: canCancel ? await carCancellationTerms(booking) : null,
  });
};

export const createStaffCarBookingBody = z.object({
  ...rentalFields,
  guestName: text(100).min(2),
  guestPhone: text(30).min(5),
  guestEmail: z.union([z.literal(""), z.email()]).default(""),
  // Set when the guest has already paid in full.
  paidWith: paymentMethod.optional(),
});

// New Car Booking Controller (for bookings by phone or WhatsApp)
export const createStaffCarBookingController = async (
  req: Request,
  res: Response,
) => {
  const { carId, guestName, guestPhone, guestEmail, paidWith, ...rental } =
    createStaffCarBookingBody.parse(req.body);
  const car = await findById(CarsTable, carId);
  if (!car) throw new HttpError(404, "Car not found");
  const staffName = req.staff!.name;
  let booking = await createCarBooking(
    car,
    { source: "staff", guestName, guestPhone, guestEmail },
    rental,
    staffName,
  );
  if (paidWith) {
    booking = await confirmCarBooking(
      booking._id,
      { amount: booking.total, method: paidWith },
      staffName,
    );
  }
  res.status(201).json(await toResponse(req, booking));
};

export const confirmCarPaymentBody = z.object({ method: paymentMethod });

// Record Payment Controller (cash, transfer or any payment outside Paymob)
export const confirmCarPaymentController = async (
  req: Request,
  res: Response,
) => {
  const { method } = confirmCarPaymentBody.parse(req.body);
  const booking = await findBooking(req);
  if (booking.status === "confirmed") {
    throw new HttpError(409, "This booking is already paid");
  }
  const confirmed = await confirmCarBooking(
    booking._id,
    { amount: booking.total, method },
    req.staff!.name,
  );
  res.json(await toResponse(req, confirmed));
};

// Get Drivers for a Booking Controller (who can take this trip)
export const getBookingDriversController = async (
  req: Request,
  res: Response,
) => {
  const booking = await findBooking(req);
  const [drivers, busy] = await Promise.all([
    find(
      DriversTable,
      or(
        eq(DriversTable.active, true),
        booking.driverId ? eq(DriversTable._id, booking.driverId) : undefined,
      ),
      { orderBy: [asc(DriversTable.name)] },
    ),
    busyIds({ from: booking.pickUpAt, to: booking.dropOffAt }, booking._id),
  ]);
  const taken = new Set(busy);
  const lastDay = cairoDay(booking.dropOffAt);
  res.json(
    drivers.map((driver) => ({
      _id: driver._id,
      name: driver.name,
      phone: driver.phone,
      rating: driver.rating ?? null,
      status:
        booking.driverId === driver._id
          ? "assigned"
          : taken.has(driver._id)
            ? "busy"
            : driver.licenceValidUntil < lastDay
              ? "licence_expires"
              : "available",
    })),
  );
};

export const assignDriverBody = z.object({
  driverId: objectId,
  plate: text(20).min(1).optional(),
  sendDetailsAutomatically: z.boolean().default(true),
});

// Assign Driver Controller
export const assignDriverController = async (req: Request, res: Response) => {
  const { driverId, ...details } = assignDriverBody.parse(req.body);
  const booking = await findBooking(req);
  const driver = await findById(DriversTable, driverId);
  if (!driver) throw new HttpError(404, "Driver not found");
  const updated = await assignDriver(booking, driver, details, req.staff!.name);
  res.json(await toResponse(req, updated));
};

// Send Driver Details Controller (shows them to the guest before their time)
export const sendDriverDetailsController = async (
  req: Request,
  res: Response,
) => {
  const booking = await findBooking(req);
  if (booking.service === "with_driver" && !booking.driverId) {
    throw new HttpError(409, "Assign a driver first");
  }
  const updated = await change(
    CarBookingsTable,
    { _id: booking._id, status: "confirmed" },
    (current) => ({
      detailsSentAt: new Date(),
      activity: [
        ...current.activity,
        activity("driver_details_sent", req.staff!.name),
      ],
    }),
  );
  if (!updated) throw new HttpError(409, "This booking isn't confirmed");
  res.json(await toResponse(req, updated));
};

export const cancelCarBookingBody = z.object({
  reason: text(500).optional(),
  // Leave it out to charge what the cancellation policy says.
  fee: z.number().int().min(0).optional(),
});

// Cancel Car Booking Controller (also approves a guest's request)
export const cancelCarBookingController = async (
  req: Request,
  res: Response,
) => {
  const body = cancelCarBookingBody.parse(req.body ?? {});
  const booking = await findBooking(req);
  if (!["awaiting_payment", "confirmed"].includes(booking.status)) {
    throw new HttpError(409, "This booking can't be cancelled");
  }
  checkRefundPermission(req, booking);
  const request =
    booking.cancelRequest?.status === "pending" ? booking.cancelRequest : null;
  const fee =
    body.fee ??
    // What the guest was told, however long approval takes.
    request?.fee ??
    (await carCancellationTerms(booking)).cancellationFee;
  if (fee > booking.amountPaid) {
    throw new HttpError(400, "The charge is more than the guest paid");
  }
  const cancelled = await cancelCarBooking(booking, {
    reason: body.reason ?? request?.reason ?? undefined,
    fee,
    staffName: req.staff!.name,
  });
  res.json(await toResponse(req, cancelled));
};

export const declineCarCancellationBody = z.object({
  reason: text(500).min(1, "Tell the guest why"),
});

// Decline Cancellation Controller
export const declineCarCancellationController = async (
  req: Request,
  res: Response,
) => {
  const { reason } = declineCarCancellationBody.parse(req.body);
  const booking = await findBooking(req);
  checkRefundPermission(req, booking);
  const updated = await change(
    CarBookingsTable,
    [{ _id: booking._id, status: "confirmed" }, CANCEL_PENDING],
    (current) => ({
      cancelRequest: {
        ...current.cancelRequest!,
        status: "declined" as const,
        declineReason: reason,
        decidedBy: req.staff!.name,
        decidedAt: new Date().toISOString(),
      },
      activity: [
        ...current.activity,
        activity("cancel_declined", req.staff!.name),
      ],
    }),
  );
  if (!updated) throw new HttpError(409, "There is no open request to cancel");
  await notifyRental("request_declined", updated, {
    event: String(Date.parse(updated.cancelRequest!.requestedAt)),
    values: () => ({ Reason: reason }),
  });
  res.json(await toResponse(req, updated));
};
