import { Types } from "mongoose";
import BookingsModel, { Booking } from "../models/bookings.model";
import CarBookingsModel from "../models/carBookings.model";
import FavoritesModel from "../models/favorites.model";
import GuestsModel, { Guest } from "../models/guests.model";
import IdDocumentsModel from "../models/idDocuments.model";
import NotificationsModel from "../models/notifications.model";
import ReviewsModel from "../models/reviews.model";
import { expireUnpaid } from "./bookings";
import { expireUnpaidCars } from "./carBookings";
import { HttpError } from "./httpError";
import { deleteUnusedImages } from "./images";
import { todayInCairo } from "./pricing";
import { updateRating } from "./reviews";
import { endAllSessions } from "./sessions";

// What stays with the business: a cancelled booking keeps only its charge.
export const KEPT_AMOUNT = {
  $cond: [
    { $eq: ["$status", "cancelled"] },
    { $ifNull: ["$cancellationFee", 0] },
    "$amountPaid",
  ],
};

export type GuestTotals = {
  _id: Types.ObjectId;
  bookings: number;
  paid: number;
};

// Bookings and payments of each guest, apartments and cars together.
export const guestTotals = (guestIds?: Types.ObjectId[]) => {
  const mine = {
    guestId: guestIds ? { $in: guestIds } : { $exists: true, $ne: null },
  };
  const fields = {
    $project: {
      guestId: 1,
      counted: { $cond: [{ $eq: ["$status", "confirmed"] }, 1, 0] },
      kept: KEPT_AMOUNT,
    },
  };
  return BookingsModel.aggregate<GuestTotals>([
    { $match: mine },
    fields,
    {
      $unionWith: {
        coll: CarBookingsModel.collection.name,
        pipeline: [{ $match: mine }, fields],
      },
    },
    {
      $group: {
        _id: "$guestId",
        bookings: { $sum: "$counted" },
        paid: { $sum: "$kept" },
      },
    },
  ]);
};

const checkNothingUpcoming = async (guestId: Types.ObjectId) => {
  await Promise.all([expireUnpaid(), expireUnpaidCars()]);
  const now = new Date();
  const statuses: Booking["status"][] = ["awaiting_payment", "confirmed"];
  const open = { guestId, status: { $in: statuses } };
  const [stay, car] = await Promise.all([
    BookingsModel.exists({ ...open, checkOut: { $gte: todayInCairo() } }),
    CarBookingsModel.exists({ ...open, dropOffAt: { $gt: now } }),
  ]);
  if (stay || car) {
    throw new HttpError(409, "Upcoming bookings must be cancelled first");
  }
};

// Removes everything about the person. Bookings stay without a name, because
// accounting needs their payments.
export const deleteGuest = async (guest: Guest) => {
  await checkNothingUpcoming(guest._id);
  const guestId = guest._id;
  const reviews = await ReviewsModel.find({ guestId });
  await GuestsModel.deleteOne({ _id: guestId });
  const anonymous = {
    $set: { guestName: "Deleted guest", guestPhone: "", guestEmail: "" },
    $unset: { guestId: 1 },
  };
  await Promise.all([
    endAllSessions(guestId),
    IdDocumentsModel.deleteMany({ guestId }),
    FavoritesModel.deleteMany({ guestId }),
    NotificationsModel.deleteMany({ guestId }),
    ReviewsModel.deleteMany({ guestId }),
    BookingsModel.updateMany({ guestId }, anonymous),
    CarBookingsModel.updateMany({ guestId }, anonymous),
  ]);
  for (const id of new Set(reviews.map((r) => String(r.apartmentId)))) {
    await updateRating(new Types.ObjectId(id));
  }
  await deleteUnusedImages([
    ...reviews.flatMap((review) => review.photoIds),
    ...(guest.photoId ? [guest.photoId] : []),
  ]);
};
