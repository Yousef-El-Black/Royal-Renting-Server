import { Request } from "express";
import { exists, filled, find, findById, findOne } from "../db/queries";
import ApartmentsTable, { Apartment } from "../models/apartments.model";
import AreasTable from "../models/areas.model";
import { getRules } from "../models/bookingRules.model";
import { Booking } from "../models/bookings.model";
import ChangeRequestsTable, {
  ChangeRequest,
} from "../models/changeRequests.model";
import IdDocumentsTable from "../models/idDocuments.model";
import ReviewsTable from "../models/reviews.model";
import { arrivalTime, departureTime } from "./bookings";
import { canEncrypt } from "./encryption";
import { imageUrl } from "./images";
import { pickDetail, pickText, requestLanguage } from "./locale";
import { findRefunds } from "./payments";
import { todayInCairo } from "./pricing";
import { canReview } from "./reviews";

const stage = (booking: Booking, today: string) => {
  if (booking.status !== "confirmed") return booking.status;
  if (booking.checkOut < today) return "completed";
  if (booking.checkOut === today) return "departs_today";
  if (booking.checkIn === today) return "arrives_today";
  return booking.checkIn < today ? "staying" : "confirmed";
};

export const guideAvailableAt = async (
  booking: Booking,
  apartment: Apartment | null,
) => {
  const hours =
    apartment?.checkInGuide?.sendHoursBefore ??
    (await getRules()).guideHoursBefore;
  const automatic = new Date(
    arrivalTime(booking).getTime() - hours * 60 * 60 * 1000,
  );
  return booking.guideSentAt && booking.guideSentAt < automatic
    ? booking.guideSentAt
    : automatic;
};

// Staff can open the guide without an ID by sending it themselves.
export const waitsForId = async (booking: Booking) => {
  if (booking.guideSentAt || !canEncrypt()) return false;
  if (!(await getRules()).requireId) return false;
  return !(await exists(IdDocumentsTable, {
    guestId: booking.guestId,
    status: "accepted",
  }));
};

export const toChangeView = (request: ChangeRequest) => ({
  _id: request._id,
  type: request.type,
  status: request.status,
  checkIn: request.checkIn ?? undefined,
  checkOut: request.checkOut ?? undefined,
  nightCount: request.nights.length,
  difference: request.difference,
  reason: request.reason ?? undefined,
  declineReason: request.declineReason ?? undefined,
  payUntil: request.holdExpiresAt ?? undefined,
  createdAt: request.createdAt,
});

const summary = (
  req: Request,
  booking: Booking,
  apartment: Apartment | undefined,
  change: ChangeRequest | undefined,
) => ({
  _id: booking._id,
  number: booking.number,
  status: booking.status,
  stage: stage(booking, todayInCairo()),
  apartment: {
    _id: booking.apartmentId,
    title: pickText(booking.apartmentTitle, requestLanguage(req)),
    cover: apartment?.photos[0]
      ? imageUrl(req, apartment.photos[0].imageId)
      : null,
  },
  checkIn: booking.checkIn,
  checkOut: booking.checkOut,
  checkInTime: booking.checkInTime,
  checkOutTime: booking.checkOutTime,
  nightCount: booking.nights.length,
  adults: booking.adults,
  children: booking.children,
  total: booking.total,
  paymentMethod: booking.paymentMethod ?? null,
  payUntil: booking.holdExpiresAt ?? null,
  openChange: change ? toChangeView(change) : null,
});

const loadRelated = async (bookings: Booking[]) => {
  const [apartments, changes] = await Promise.all([
    find(ApartmentsTable, { _id: bookings.map((b) => b.apartmentId) }),
    find(ChangeRequestsTable, {
      bookingId: bookings.map((b) => b._id),
      open: true,
    }),
  ]);
  return {
    apartments: new Map(apartments.map((a) => [a._id, a])),
    changes: new Map(changes.map((c) => [c.bookingId, c])),
  };
};

export const toBookingList = async (
  req: Request,
  bookings: Booking[],
  forStaff = false,
) => {
  const [{ apartments, changes }, documents] = await Promise.all([
    loadRelated(bookings),
    forStaff
      ? find(IdDocumentsTable, {
          guestId: filled(bookings.map((b) => b.guestId)),
        })
      : [],
  ]);
  const idStatuses = new Map(
    documents.map(({ guestId, status }) => [guestId, status] as const),
  );
  return bookings.map((booking) => ({
    ...summary(
      req,
      booking,
      apartments.get(booking.apartmentId),
      changes.get(booking._id),
    ),
    ...(forStaff && {
      source: booking.source,
      guestId: booking.guestId ?? null,
      guestName: booking.guestName,
      guestPhone: booking.guestPhone,
      // Guests without an account can't upload an ID.
      idStatus: booking.guestId
        ? (idStatuses.get(booking.guestId) ?? "not_uploaded")
        : null,
    }),
  }));
};

const money = async (booking: Booking) => ({
  nights: booking.nights,
  serviceFee: booking.serviceFee,
  amountPaid: booking.amountPaid,
  refunds: (await findRefunds([booking._id]))(booking._id),
  cancelledAt: booking.cancelledAt ?? null,
  cancelReason: booking.cancelReason ?? null,
  cancellationFee: booking.cancellationFee ?? null,
});

export const toGuestBooking = async (req: Request, booking: Booking) => {
  const { apartments, changes } = await loadRelated([booking]);
  const apartment = apartments.get(booking.apartmentId);
  const lang = requestLanguage(req);
  const area = apartment?.areaId
    ? await findById(AreasTable, apartment.areaId)
    : null;
  const text = pickDetail(apartment?.details, lang);
  const confirmed = booking.status === "confirmed";
  const review = await findOne(ReviewsTable, { bookingId: booking._id });
  return {
    ...summary(req, booking, apartment, changes.get(booking._id)),
    ...(await money(booking)),
    location: area
      ? { name: pickText(area.name, lang), city: pickText(area.city, lang) }
      : null,
    // Shared only once the booking is confirmed.
    address: confirmed ? (text?.address ?? null) : null,
    guideAvailableAt:
      confirmed && apartment?.checkInGuide?.enabled !== false
        ? await guideAvailableAt(booking, apartment ?? null)
        : null,
    idRequired: confirmed && (await waitsForId(booking)),
    canReview: canReview(booking) && !review,
    review: review
      ? { rating: review.rating, text: review.text, status: review.status }
      : null,
  };
};

export const toStaffBooking = async (req: Request, booking: Booking) => {
  const [listed] = await toBookingList(req, [booking], true);
  const apartment = await findById(ApartmentsTable, booking.apartmentId);
  return {
    ...listed,
    ...(await money(booking)),
    guestEmail: booking.guestEmail,
    doorCode: booking.doorCode
      ? {
          code: booking.doorCode,
          validFrom: arrivalTime(booking),
          validUntil: departureTime(booking),
        }
      : null,
    wifiName: apartment?.checkInGuide?.wifiName ?? "",
    guideAvailableAt: await guideAvailableAt(booking, apartment),
    guideOpenedAt: booking.guideOpenedAt ?? null,
    activity: booking.activity,
    createdAt: booking.createdAt,
  };
};
