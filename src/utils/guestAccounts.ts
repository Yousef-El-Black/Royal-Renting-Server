import { gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "../db";
import { exists, find, remove, update } from "../db/queries";
import BookingsTable, { Booking } from "../models/bookings.model";
import CarBookingsTable from "../models/carBookings.model";
import FavoritesTable from "../models/favorites.model";
import GuestsTable, { Guest } from "../models/guests.model";
import IdDocumentsTable, { IdPhotosTable } from "../models/idDocuments.model";
import NotificationsTable from "../models/notifications.model";
import ReviewsTable from "../models/reviews.model";
import { expireUnpaid } from "./bookings";
import { expireUnpaidCars } from "./carBookings";
import { HttpError } from "./httpError";
import { deleteUnusedImages } from "./images";
import { todayInCairo } from "./pricing";
import { updateRating } from "./reviews";
import { endAllSessions } from "./sessions";

// Bookings and payments of each guest, apartments and cars together.
export const guestTotals = async (guestIds?: string[]) => {
  const rows = await Promise.all(
    [BookingsTable, CarBookingsTable].map((table) =>
      db
        .select({
          _id: table.guestId,
          bookings: sql`sum(${table.status} = 'confirmed')`.mapWith(Number),
          // What stays with the business: a cancelled booking keeps only its
          // charge.
          paid: sql`sum(if(${table.status} = 'cancelled', coalesce(${table.cancellationFee}, 0), ${table.amountPaid}))`.mapWith(
            Number,
          ),
        })
        .from(table)
        .where(
          guestIds
            ? inArray(table.guestId, guestIds)
            : isNotNull(table.guestId),
        )
        .groupBy(table.guestId),
    ),
  );
  const totals = new Map<string, { bookings: number; paid: number }>();
  for (const { _id, bookings, paid } of rows.flat()) {
    const other = totals.get(_id!) ?? { bookings: 0, paid: 0 };
    totals.set(_id!, {
      bookings: other.bookings + bookings,
      paid: other.paid + paid,
    });
  }
  return [...totals].map(([_id, total]) => ({ _id, ...total }));
};

const checkNothingUpcoming = async (guestId: string) => {
  await Promise.all([expireUnpaid(), expireUnpaidCars()]);
  const now = new Date();
  const statuses: Booking["status"][] = ["awaiting_payment", "confirmed"];
  const open = { guestId, status: statuses };
  const [stay, car] = await Promise.all([
    exists(BookingsTable, [open, gte(BookingsTable.checkOut, todayInCairo())]),
    exists(CarBookingsTable, [open, gt(CarBookingsTable.dropOffAt, now)]),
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
  const reviews = await find(ReviewsTable, { guestId });
  await remove(GuestsTable, { _id: guestId });
  const anonymous = {
    guestId: null,
    guestName: "Deleted guest",
    guestPhone: "",
    guestEmail: "",
  };
  await Promise.all([
    endAllSessions(guestId),
    remove(IdDocumentsTable, { guestId }),
    remove(IdPhotosTable, { guestId }),
    remove(FavoritesTable, { guestId }),
    remove(NotificationsTable, { guestId }),
    remove(ReviewsTable, { guestId }),
    update(BookingsTable, { guestId }, anonymous),
    update(CarBookingsTable, { guestId }, anonymous),
  ]);
  for (const id of new Set(reviews.map((r) => r.apartmentId))) {
    await updateRating(id);
  }
  await deleteUnusedImages([
    ...reviews.flatMap((review) => review.photoIds),
    ...(guest.photoId ? [guest.photoId] : []),
  ]);
};
