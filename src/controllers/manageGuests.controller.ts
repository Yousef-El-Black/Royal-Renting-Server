import { Request, Response } from "express";
import { SQL, desc, eq, gte, inArray, or } from "drizzle-orm";
import { z } from "zod";
import {
  change,
  contains,
  count,
  find,
  findById,
  findOne,
  pageOf,
} from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import BookingsTable from "../models/bookings.model";
import CarBookingsTable from "../models/carBookings.model";
import FavoritesTable from "../models/favorites.model";
import GuestsTable, { Guest } from "../models/guests.model";
import IdDocumentsTable from "../models/idDocuments.model";
import ReviewsTable from "../models/reviews.model";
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

const findGuest = async (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  const guest = id.success ? await findById(GuestsTable, id.data) : null;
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
  const tabs: Record<typeof tab, SQL | undefined> = {
    all: undefined,
    new: gte(GuestsTable.createdAt, month),
    returning: inArray(
      GuestsTable._id,
      returning.map(({ _id }) => _id),
    ),
    blocked: eq(GuestsTable.status, "blocked"),
  };
  const filter = [
    tabs[tab],
    q
      ? or(
          contains(GuestsTable.fullName, q),
          contains(GuestsTable.email, q.toLowerCase()),
          contains(GuestsTable.phone, q),
        )
      : undefined,
  ];
  const [guests, total, accounts, newAccounts, idsToReview] = await Promise.all(
    [
      find(GuestsTable, filter, {
        orderBy: [desc(GuestsTable.lastSeenAt), desc(GuestsTable._id)],
        ...pageOf(page, PAGE_SIZE),
      }),
      count(GuestsTable, filter),
      count(GuestsTable),
      count(GuestsTable, tabs.new),
      count(IdDocumentsTable, { status: "pending" }),
    ],
  );
  const documents = await find(IdDocumentsTable, {
    guestId: guests.map(({ _id }) => _id),
  });
  const totalsById = new Map(totals.map((item) => [item._id, item]));
  const documentById = new Map(documents.map((d) => [d.guestId, d]));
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
      bookings: totalsById.get(guest._id)?.bookings ?? 0,
      totalPaid: totalsById.get(guest._id)?.paid ?? 0,
      idStatus: documentById.get(guest._id)?.status ?? "not_uploaded",
    })),
  });
};

const toProfile = async (req: Request, guest: Guest) => {
  const guestId = guest._id;
  const [stays, cars, reviews, favorites, document, [totals]] =
    await Promise.all([
      find(BookingsTable, { guestId }, { orderBy: [desc(BookingsTable._id)] }),
      find(
        CarBookingsTable,
        { guestId },
        { orderBy: [desc(CarBookingsTable._id)] },
      ),
      find(ReviewsTable, { guestId }),
      find(FavoritesTable, { guestId }),
      findOne(IdDocumentsTable, { guestId }),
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
      await find(ApartmentsTable, {
        _id: favorites.map(({ apartmentId }) => apartmentId),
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
  const { _id } = await findGuest(req);
  const guest = await change(GuestsTable, { _id }, input);
  if (input.status === "blocked") await endAllSessions(_id);
  res.json(await toProfile(req, guest!));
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
