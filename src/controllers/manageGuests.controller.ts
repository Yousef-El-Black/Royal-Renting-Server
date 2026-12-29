import { Request, Response } from "express";
import { QueryFilter } from "mongoose";
import { z } from "zod";
import ApartmentsModel from "../models/apartments.model";
import BookingsModel from "../models/bookings.model";
import CarBookingsModel from "../models/carBookings.model";
import FavoritesModel from "../models/favorites.model";
import GuestsModel, { Guest } from "../models/guests.model";
import IdDocumentsModel from "../models/idDocuments.model";
import ReviewsModel from "../models/reviews.model";
import { toGuestView } from "../utils/apartmentViews";
import { toBookingList } from "../utils/bookingViews";
import { toStaffCarBookings } from "../utils/carViews";
import { deleteGuest, guestTotals } from "../utils/guestAccounts";
import { HttpError } from "../utils/httpError";
import { imageUrl } from "../utils/images";
import { objectId } from "../utils/objectId";
import { cairoTime, todayInCairo } from "../utils/pricing";
import { endAllSessions } from "../utils/sessions";
import { profileBody } from "./guests.controller";
import { toIdStatus } from "./idDocuments.controller";

const PAGE_SIZE = 10;
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const findGuest = async (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  const guest = id.success ? await GuestsModel.findById(id.data) : null;
  if (!guest) throw new HttpError(404, "Guest not found");
  return guest;
};

const account = (req: Request, guest: Guest) => ({
  _id: guest._id,
  fullName: guest.fullName,
  email: guest.email,
  phone: guest.phone,
  nationality: guest.nationality,
  language: guest.language,
  photo: guest.photoId ? imageUrl(req, guest.photoId) : null,
  signInMethod: "email",
  status: guest.status,
  lastSeenAt: guest.lastSeenAt ?? null,
  createdAt: guest.createdAt,
});

export const getGuestsQuery = z.object({
  tab: z.enum(["all", "new", "returning", "blocked"]).default("all"),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

// Get Guests Controller
export const getGuestsController = async (req: Request, res: Response) => {
  const { tab, q, page } = getGuestsQuery.parse(req.query);
  const month = cairoTime(`${todayInCairo().slice(0, 7)}-01`, "00:00");
  const totals = await guestTotals();
  const booked = totals.filter(({ bookings }) => bookings >= 1);
  const returning = totals.filter(({ bookings }) => bookings >= 2);
  const tabs: Record<typeof tab, QueryFilter<Guest>> = {
    all: {},
    new: { createdAt: { $gte: month } },
    returning: { _id: { $in: returning.map(({ _id }) => _id) } },
    blocked: { status: "blocked" },
  };
  const search = q && { $regex: escapeRegex(q), $options: "i" };
  const filter: QueryFilter<Guest> = {
    ...tabs[tab],
    ...(search && {
      $or: [{ fullName: search }, { email: search }, { phone: search }],
    }),
  };
  const [guests, total, accounts, newAccounts, idsToReview] = await Promise.all(
    [
      GuestsModel.find(filter)
        .sort({ lastSeenAt: -1, _id: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE),
      GuestsModel.countDocuments(filter),
      GuestsModel.countDocuments(),
      GuestsModel.countDocuments(tabs.new),
      IdDocumentsModel.countDocuments({ status: "pending" }),
    ],
  );
  const documents = await IdDocumentsModel.find({
    guestId: { $in: guests.map(({ _id }) => _id) },
  });
  const totalsById = new Map(totals.map((item) => [String(item._id), item]));
  const documentById = new Map(documents.map((d) => [String(d.guestId), d]));
  res.json({
    stats: {
      accounts,
      newThisMonth: newAccounts,
      booked: booked.length,
      returning: returning.length,
      idsToReview,
    },
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    guests: guests.map((guest) => ({
      ...account(req, guest),
      bookings: totalsById.get(guest.id)?.bookings ?? 0,
      totalPaid: totalsById.get(guest.id)?.paid ?? 0,
      idStatus: documentById.get(guest.id)?.status ?? "not_uploaded",
    })),
  });
};

const toProfile = async (req: Request, guest: Guest) => {
  const guestId = guest._id;
  const [stays, cars, reviews, favorites, document, [totals]] =
    await Promise.all([
      BookingsModel.find({ guestId }).sort({ _id: -1 }),
      CarBookingsModel.find({ guestId }).sort({ _id: -1 }),
      ReviewsModel.find({ guestId }),
      FavoritesModel.find({ guestId }).sort({ _id: -1 }),
      IdDocumentsModel.findOne({ guestId }),
      guestTotals([guestId]),
    ]);
  const confirmed = stays.filter(({ status }) => status === "confirmed");
  const nights = confirmed.reduce((sum, stay) => sum + stay.nights.length, 0);
  const points = reviews.reduce((sum, { rating }) => sum + rating, 0);
  const oneDecimal = (value: number) => Math.round(value * 10) / 10;
  return {
    ...account(req, guest),
    notes: guest.notes,
    id: toIdStatus(document),
    stats: {
      totalPaid: totals?.paid ?? 0,
      bookings: totals?.bookings ?? 0,
      apartmentBookings: confirmed.length,
      nights,
      averageStay: confirmed.length ? oneDecimal(nights / confirmed.length) : 0,
      averageRating: reviews.length
        ? oneDecimal(points / reviews.length)
        : null,
      reviews: reviews.length,
    },
    bookings: await toBookingList(req, stays, true),
    carBookings: await toStaffCarBookings(req, cars),
    favorites: await toGuestView(
      req,
      await ApartmentsModel.find({
        _id: { $in: favorites.map(({ apartmentId }) => apartmentId) },
      }),
    ),
  };
};

// Get Guest Profile Controller
export const getGuestController = async (req: Request, res: Response) => {
  res.json(await toProfile(req, await findGuest(req)));
};

export const updateGuestBody = profileBody
  .pick({ fullName: true, phone: true, nationality: true })
  .extend({
    notes: z.string().trim().max(2000).optional(),
    status: z.enum(["active", "blocked"]).optional(),
  });

// Update Guest Controller (details, notes, or blocking the account)
export const updateGuestController = async (req: Request, res: Response) => {
  const input = updateGuestBody.parse(req.body);
  const guest = await findGuest(req);
  guest.set(input);
  await guest.save();
  if (input.status === "blocked") await endAllSessions(guest._id);
  res.json(await toProfile(req, guest));
};

export const deleteGuestBody = z.object({ confirmName: z.string().trim() });

// Delete Guest Controller
export const deleteGuestController = async (req: Request, res: Response) => {
  const { confirmName } = deleteGuestBody.parse(req.body ?? {});
  const guest = await findGuest(req);
  // An account without a name is confirmed with its email.
  if (confirmName !== (guest.fullName || guest.email)) {
    throw new HttpError(400, "Type the guest's name to confirm");
  }
  await deleteGuest(guest);
  res.json({ message: "Account deleted" });
};
