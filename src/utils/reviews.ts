import { Request } from "express";
import { Types } from "mongoose";
import ApartmentsModel from "../models/apartments.model";
import { Booking } from "../models/bookings.model";
import ReviewsModel, { LIKED, Review } from "../models/reviews.model";
import { departureTime } from "./bookings";
import { imageUrl } from "./images";
import { cairoDay } from "./pricing";

export const canReview = (booking: Booking) =>
  booking.status === "confirmed" && departureTime(booking) <= new Date();

// Keeps the rating shown on the apartment equal to its published reviews.
export const updateRating = async (apartmentId: Types.ObjectId) => {
  const [totals] = await ReviewsModel.aggregate<{
    average: number;
    count: number;
  }>([
    { $match: { apartmentId, status: "published" } },
    {
      $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } },
    },
  ]);
  await ApartmentsModel.updateOne(
    { _id: apartmentId },
    {
      ratingAverage: Math.round((totals?.average ?? 0) * 10) / 10,
      ratingCount: totals?.count ?? 0,
    },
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

// The number of reviews with each rating, and how many liked each thing.
export const summarize = async (filter: object) => {
  const [ratings, likes] = await Promise.all([
    ReviewsModel.aggregate<{ _id: number; count: number }>([
      { $match: { status: "published", ...filter } },
      { $group: { _id: "$rating", count: { $sum: 1 } } },
    ]),
    ReviewsModel.aggregate<{ _id: string; count: number }>([
      { $match: { status: "published", ...filter } },
      { $unwind: "$liked" },
      { $group: { _id: "$liked", count: { $sum: 1 } } },
    ]),
  ]);
  const count = ratings.reduce((sum, item) => sum + item.count, 0);
  const points = ratings.reduce((sum, item) => sum + item._id * item.count, 0);
  const find = (list: { _id: unknown; count: number }[], id: unknown) =>
    list.find((item) => item._id === id)?.count ?? 0;
  return {
    average: count ? Math.round((points / count) * 10) / 10 : 0,
    count,
    stars: [5, 4, 3, 2, 1].map((stars) => ({
      stars,
      count: find(ratings, stars),
    })),
    liked: LIKED.map((name) => ({ name, count: find(likes, name) })),
  };
};
