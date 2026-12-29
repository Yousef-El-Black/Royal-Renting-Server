import { Request, Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import ApartmentsModel from "../models/apartments.model";
import { getRules } from "../models/bookingRules.model";
import BookingsModel from "../models/bookings.model";
import ReviewsModel, { LIKED } from "../models/reviews.model";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages, saveImage } from "../utils/images";
import { objectId } from "../utils/objectId";
import {
  canReview,
  summarize,
  toGuestReview,
  toStaffReview,
  updateRating,
} from "../utils/reviews";

const PAGE_SIZE = 10;
const page = z.coerce.number().int().min(1).default(1);
const reply = z.string().trim().max(1000);

export const createReviewBody = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  liked: z
    .preprocess(
      (value) =>
        typeof value === "string" ? value.split(",").filter(Boolean) : value,
      z.array(z.enum(LIKED)).max(LIKED.length),
    )
    .default([]),
  text: z.string().trim().max(2000).default(""),
});

// Create Review Controller (JSON, or a form when it has photos)
export const createReviewController = async (req: Request, res: Response) => {
  const input = createReviewBody.parse(req.body ?? {});
  const guest = req.guest!;
  const id = objectId.safeParse(req.params.id);
  const booking = id.success
    ? await BookingsModel.findOne({ _id: id.data, guestId: guest._id })
    : null;
  if (!booking) throw new HttpError(404, "Booking not found");
  if (!canReview(booking)) {
    throw new HttpError(409, "You can review your stay after check-out");
  }
  if (await ReviewsModel.exists({ bookingId: booking._id })) {
    throw new HttpError(409, "You have already reviewed this stay");
  }
  const { autoPublishReviews } = await getRules();
  const photoIds: Types.ObjectId[] = [];
  try {
    for (const file of (req.files as Express.Multer.File[]) ?? []) {
      photoIds.push(await saveImage(file.buffer));
    }
    const review = await ReviewsModel.create({
      ...input,
      liked: [...new Set(input.liked)],
      photoIds,
      bookingId: booking._id,
      apartmentId: booking.apartmentId,
      apartmentTitle: booking.apartmentTitle,
      guestId: guest._id,
      guestName: guest.fullName || booking.guestName,
      status: autoPublishReviews && input.rating >= 4 ? "published" : "pending",
    });
    await updateRating(booking.apartmentId);
    res.status(201).json({
      message: "Thanks for your review",
      status: review.status,
    });
  } catch (err) {
    await deleteUnusedImages(photoIds);
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, "You have already reviewed this stay");
    }
    throw err;
  }
};

const SORTS = {
  newest: { _id: -1 },
  highest: { rating: -1, _id: -1 },
  lowest: { rating: 1, _id: -1 },
  photos: { _id: -1 },
} as const;

export const getApartmentReviewsQuery = z.object({
  sort: z.enum(["newest", "highest", "lowest", "photos"]).default("newest"),
  page,
});

// Get Apartment Reviews Controller (for guests)
export const getApartmentReviewsController = async (
  req: Request,
  res: Response,
) => {
  const query = getApartmentReviewsQuery.parse(req.query);
  const id = objectId.safeParse(req.params.id);
  const apartment = id.success
    ? await ApartmentsModel.exists({ _id: id.data, visible: { $ne: false } })
    : null;
  if (!apartment) throw new HttpError(404, "Apartment not found");
  const filter = {
    apartmentId: apartment._id,
    status: "published" as const,
    // "With photos" keeps only the reviews that have one.
    ...(query.sort === "photos" && { "photoIds.0": { $exists: true } }),
  };
  const [summary, reviews, total] = await Promise.all([
    summarize({ apartmentId: apartment._id }),
    ReviewsModel.find(filter)
      .sort(SORTS[query.sort])
      .skip((query.page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    ReviewsModel.countDocuments(filter),
  ]);
  res.json({
    ...summary,
    page: query.page,
    pages: Math.ceil(total / PAGE_SIZE),
    reviews: reviews.map((review) => toGuestReview(req, review)),
  });
};

export const manageReviewsQuery = z.object({
  tab: z.enum(["pending", "published", "hidden"]).default("pending"),
  page,
});

// Get Reviews for the Dashboard Controller
export const manageReviewsController = async (req: Request, res: Response) => {
  const query = manageReviewsQuery.parse(req.query);
  const filter = { status: query.tab };
  const [summary, pending, total, reviews, topRated] = await Promise.all([
    summarize({}),
    ReviewsModel.countDocuments({ status: "pending" }),
    ReviewsModel.countDocuments(filter),
    ReviewsModel.find(filter)
      .sort({ _id: -1 })
      .skip((query.page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    ApartmentsModel.find({ ratingCount: { $gt: 0 } })
      .sort({ ratingAverage: -1, ratingCount: -1 })
      .limit(3),
  ]);
  res.json({
    pending,
    summary,
    topRated: topRated.map((apartment) => ({
      _id: apartment._id,
      title: apartment.details[0]?.title,
      average: apartment.ratingAverage,
      count: apartment.ratingCount,
    })),
    total,
    page: query.page,
    pages: Math.ceil(total / PAGE_SIZE),
    reviews: reviews.map((review) => toStaffReview(req, review)),
  });
};

export const updateReviewBody = z
  .object({ status: z.enum(["published", "hidden"]), reply })
  .partial();

// Update Review Controller (publish, hide or reply)
export const updateReviewController = async (req: Request, res: Response) => {
  const input = updateReviewBody.parse(req.body);
  const id = objectId.safeParse(req.params.id);
  const review = id.success
    ? await ReviewsModel.findByIdAndUpdate(
        id.data,
        { $set: input },
        { returnDocument: "after" },
      )
    : null;
  if (!review) throw new HttpError(404, "Review not found");
  await updateRating(review.apartmentId);
  res.json(toStaffReview(req, review));
};
