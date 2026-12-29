import { Request, Response } from "express";
import { QueryFilter } from "mongoose";
import { z } from "zod";
import { can } from "../middleware/auth";
import { PAYMENT_METHODS } from "../models/bookings.model";
import CarBookingsModel, { CarBooking } from "../models/carBookings.model";
import CarsModel from "../models/cars.model";
import DriversModel from "../models/drivers.model";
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
const escapeRegex = (value: string) =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const paymentMethod = z.enum(PAYMENT_METHODS);

const toResponse = async (req: Request, booking: CarBooking) =>
  (await toStaffCarBookings(req, [booking]))[0];

const findBooking = async (req: Request) => {
  await expireUnpaidCars();
  const id = objectId.safeParse(req.params.id);
  const booking = id.success ? await CarBookingsModel.findById(id.data) : null;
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
  const notEnded = { status: "confirmed" as const, dropOffAt: { $gt: now } };
  const needsDriver: QueryFilter<CarBooking> = {
    ...notEnded,
    service: "with_driver",
    driverId: null,
  };
  const ready: QueryFilter<CarBooking> = {
    ...notEnded,
    $or: [{ service: "self_drive" }, { driverId: { $ne: null } }],
  };
  const tabs: Record<typeof tab, QueryFilter<CarBooking>> = {
    all: {},
    awaiting_payment: { status: "awaiting_payment" },
    needs_driver: needsDriver,
    confirmed: { ...ready, pickUpAt: { $gt: now } },
    in_progress: { ...ready, pickUpAt: { $lte: now } },
    completed: { status: "confirmed", dropOffAt: { $lte: now } },
    cancel_requested: {
      status: "confirmed",
      "cancelRequest.status": "pending",
    },
    cancelled: { status: { $in: ["cancelled", "expired"] } },
  };
  const search = q && { $regex: escapeRegex(q), $options: "i" };
  const filter: QueryFilter<CarBooking> = {
    $and: [
      tabs[tab],
      search
        ? {
            $or: [
              { number: search },
              { guestName: search },
              { guestPhone: search },
            ],
          }
        : {},
    ],
  };
  const [bookings, total, needingDriver, cancelRequests] = await Promise.all([
    CarBookingsModel.find(filter)
      // The next trip without a driver comes first.
      .sort(tab === "needs_driver" ? { pickUpAt: 1 } : { _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    CarBookingsModel.countDocuments(filter),
    CarBookingsModel.countDocuments(needsDriver),
    CarBookingsModel.countDocuments(tabs.cancel_requested),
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
  const car = await CarsModel.findById(carId);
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
    DriversModel.find({
      $or: [{ active: true }, { _id: booking.driverId }],
    }).sort({ name: 1 }),
    busyIds({ from: booking.pickUpAt, to: booking.dropOffAt }, booking._id),
  ]);
  const taken = new Set(busy.map(String));
  const lastDay = cairoDay(booking.dropOffAt);
  res.json(
    drivers.map((driver) => ({
      _id: driver._id,
      name: driver.name,
      phone: driver.phone,
      rating: driver.rating ?? null,
      status: booking.driverId?.equals(driver._id)
        ? "assigned"
        : taken.has(driver.id)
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
  const driver = await DriversModel.findById(driverId);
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
  const updated = await CarBookingsModel.findOneAndUpdate(
    { _id: booking._id, status: "confirmed" },
    {
      $set: { detailsSentAt: new Date() },
      $push: {
        activity: {
          type: "driver_details_sent",
          at: new Date(),
          staffName: req.staff!.name,
        },
      },
    },
    { returnDocument: "after" },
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
  const updated = await CarBookingsModel.findOneAndUpdate(
    {
      _id: booking._id,
      status: "confirmed",
      "cancelRequest.status": "pending",
    },
    {
      $set: {
        "cancelRequest.status": "declined",
        "cancelRequest.declineReason": reason,
        "cancelRequest.decidedBy": req.staff!.name,
        "cancelRequest.decidedAt": new Date(),
      },
      $push: {
        activity: {
          type: "cancel_declined",
          at: new Date(),
          staffName: req.staff!.name,
        },
      },
    },
    { returnDocument: "after" },
  );
  if (!updated) throw new HttpError(409, "There is no open request to cancel");
  await notifyRental("request_declined", updated, {
    event: String(updated.cancelRequest?.requestedAt.getTime()),
    values: () => ({ Reason: reason }),
  });
  res.json(await toResponse(req, updated));
};
