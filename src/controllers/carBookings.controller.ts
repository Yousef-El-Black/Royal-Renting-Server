import { and, asc, desc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { change, count, find, findOne } from "../db/queries";
import { activity } from "../models/bookings.model";
import CarBookingsTable, {
  CANCEL_PENDING,
  CarBooking,
} from "../models/carBookings.model";
import CarsTable from "../models/cars.model";
import {
  cancelCarBooking,
  carCancellationTerms,
  createCarBooking,
  expireUnpaidCars,
} from "../utils/carBookings";
import { rentalFields } from "../utils/carInput";
import { toGuestCarBookings } from "../utils/carViews";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";

// Stops one account from holding many cars without paying.
const MAX_UNPAID_BOOKINGS = 3;

const toResponse = async (req: Request, booking: CarBooking) =>
  (await toGuestCarBookings(req, [booking]))[0];

const findMine = async (req: Request) => {
  await expireUnpaidCars();
  const id = objectId.safeParse(req.params.id);
  const booking = id.success
    ? await findOne(CarBookingsTable, {
        _id: id.data,
        guestId: req.guest!._id,
      })
    : null;
  if (!booking) throw new HttpError(404, "Booking not found");
  return booking;
};

export const createCarBookingBody = z.object({
  ...rentalFields,
  hasLicence: z.boolean().default(false),
});

// Create Car Booking Controller (holds the car until the payment time ends)
export const createCarBookingController = async (
  req: Request,
  res: Response,
) => {
  const { carId, hasLicence, ...rental } = createCarBookingBody.parse(req.body);
  const guest = req.guest!;
  if (!guest.fullName) {
    throw new HttpError(409, "Complete your profile before booking");
  }
  if (rental.service === "self_drive" && !hasLicence) {
    throw new HttpError(400, "Self-drive needs a valid driving licence");
  }
  await expireUnpaidCars();
  const unpaid = await count(CarBookingsTable, {
    guestId: guest._id,
    status: "awaiting_payment",
  });
  if (unpaid >= MAX_UNPAID_BOOKINGS) {
    throw new HttpError(409, "Pay for or cancel your other bookings first");
  }
  const car = await findOne(CarsTable, { _id: carId, visible: true });
  if (!car) throw new HttpError(404, "Car not found");
  const booking = await createCarBooking(
    car,
    {
      source: "app",
      guestId: guest._id,
      guestName: guest.fullName,
      guestPhone: guest.phone,
      guestEmail: guest.email,
    },
    rental,
  );
  res.status(201).json(await toResponse(req, booking));
};

export const getMyCarBookingsQuery = z.object({
  tab: z.enum(["upcoming", "past", "cancelled"]).default("upcoming"),
});

// Get My Car Bookings Controller
export const getMyCarBookingsController = async (
  req: Request,
  res: Response,
) => {
  const { tab } = getMyCarBookingsQuery.parse(req.query);
  await expireUnpaidCars();
  const now = new Date();
  const filters = {
    upcoming: and(
      inArray(CarBookingsTable.status, ["awaiting_payment", "confirmed"]),
      gt(CarBookingsTable.dropOffAt, now),
    ),
    past: and(
      eq(CarBookingsTable.status, "confirmed"),
      lte(CarBookingsTable.dropOffAt, now),
    ),
    cancelled: eq(CarBookingsTable.status, "cancelled"),
  };
  const bookings = await find(
    CarBookingsTable,
    [{ guestId: req.guest!._id }, filters[tab]],
    {
      orderBy: [
        (tab === "upcoming" ? asc : desc)(CarBookingsTable.pickUpAt),
        asc(CarBookingsTable._id),
      ],
    },
  );
  res.json(await toGuestCarBookings(req, bookings));
};

// Get My Car Booking Controller
export const getMyCarBookingController = async (
  req: Request,
  res: Response,
) => {
  res.json(await toResponse(req, await findMine(req)));
};

const checkCanCancel = (booking: CarBooking) => {
  if (!["awaiting_payment", "confirmed"].includes(booking.status)) {
    throw new HttpError(409, "This booking can't be cancelled");
  }
  if (new Date() >= booking.pickUpAt) {
    throw new HttpError(409, "This rental has started. Please contact us");
  }
};

// Preview My Cancellation Controller
export const getCarCancellationController = async (
  req: Request,
  res: Response,
) => {
  const booking = await findMine(req);
  checkCanCancel(booking);
  res.json(await carCancellationTerms(booking));
};

export const cancelMyCarBookingBody = z.object({
  reason: z.string().trim().max(500).optional(),
});

// Cancel My Car Booking Controller
export const cancelMyCarBookingController = async (
  req: Request,
  res: Response,
) => {
  const { reason } = cancelMyCarBookingBody.parse(req.body ?? {});
  const booking = await findMine(req);
  checkCanCancel(booking);
  const terms = await carCancellationTerms(booking);
  if (
    booking.status === "awaiting_payment" ||
    (terms.free && terms.autoRefund)
  ) {
    const cancelled = await cancelCarBooking(booking, {
      reason,
      fee: terms.cancellationFee,
    });
    return res.json({
      cancelled: true,
      booking: await toResponse(req, cancelled),
    });
  }
  const requested = await change(
    CarBookingsTable,
    [
      { _id: booking._id, status: "confirmed" },
      // Also true without any request, where "not" alone would give nothing.
      sql`not coalesce(${CANCEL_PENDING}, false)`,
    ],
    (current) => ({
      cancelRequest: {
        status: "pending" as const,
        reason,
        fee: terms.cancellationFee,
        requestedAt: new Date().toISOString(),
      },
      activity: [...current.activity, activity("cancel_requested")],
    }),
  );
  if (!requested) {
    throw new HttpError(409, "You have already asked to cancel this booking");
  }
  return res.status(202).json({
    cancelled: false,
    booking: await toResponse(req, requested),
  });
};
