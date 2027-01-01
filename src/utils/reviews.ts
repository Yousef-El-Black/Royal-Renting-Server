import { Request } from "express";
import { sql } from "drizzle-orm";
import { db } from "../db";
import { countBy, jsonIncludes, matching, update } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import { Booking } from "../models/bookings.model";
import ReviewsTable, { LIKED, Review } from "../models/reviews.model";
import { departureTime } from "./bookings";
import { imageUrl } from "./images";
import { cairoDay } from "./pricing";

export const canReview = (booking: Booking) =>
  booking.status === "confirmed" && departureTime(booking) <= new Date();

// Keeps the rating shown on the apartment equal to its published reviews.
export const updateRating = async (apartmentId: string) => {
  const { average, count } = await summarize({ apartmentId });
  await update(
    ApartmentsTable,
    { _id: apartmentId },
    { ratingAverage: average, ratingCount: count },
  );
};

// "Sara Mahmoud" becomes "Sara M." for other guests.
const publicName = (name: string) => {
  const [first, ...rest] = name.trim().split(/\s+/);
  const last = rest[rest.length - 1];
  return last ? `${first} ${[...last][0]}.` : first;
};

export const toGuestReview = (req: Request, review: Review) => ({
  _id: review._id,
  name: publicName(review.guestName),
  month: cairoDay(review.createdAt).slice(0, 7),
  rating: review.rating,
  liked: review.liked,
  text: review.text,
  photos: review.photoIds.map((id) => imageUrl(req, id)),
  reply: review.reply || null,
});

export const toStaffReview = (req: Request, review: Review) => ({
  _id: review._id,
  bookingId: review.bookingId,
  apartmentId: review.apartmentId,
  apartmentTitle: review.apartmentTitle,
  guestId: review.guestId,
  guestName: review.guestName,
  rating: review.rating,
  liked: review.liked,
  text: review.text,
  photos: review.photoIds.map((id) => imageUrl(req, id)),
  reply: review.reply,
  status: review.status,
  createdAt: review.createdAt,
});

// The published reviews with each rating, and how many liked each thing.
export const summarize = async (filter: { apartmentId?: string }) => {
  const where = { status: "published" as const, ...filter };
  const [ratings, [likes]] = await Promise.all([
    countBy(ReviewsTable, ReviewsTable.rating, where),
    db
      .select(
        Object.fromEntries(
          LIKED.map((name) => [
            name,
            sql`coalesce(sum(${jsonIncludes(ReviewsTable.liked, name)}), 0)`.mapWith(
              Number,
            ),
          ]),
        ),
      )
      .from(ReviewsTable)
      .where(matching(ReviewsTable, where)),
  ]);
  const stars = [5, 4, 3, 2, 1].map((rating) => ({
    stars: rating,
    count: ratings.get(String(rating)) ?? 0,
  }));
  const count = stars.reduce((sum, item) => sum + item.count, 0);
  const points = stars.reduce((sum, item) => sum + item.stars * item.count, 0);
  return {
    average: count ? Math.round((points / count) * 10) / 10 : 0,
    count,
    stars,
    liked: LIKED.map((name) => ({ name, count: likes[name] })),
  };
};
