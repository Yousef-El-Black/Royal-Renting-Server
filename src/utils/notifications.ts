import { Types } from "mongoose";
import { MessageKey } from "../config/messages";
import ApartmentsModel from "../models/apartments.model";
import { Booking } from "../models/bookings.model";
import { CarBooking } from "../models/carBookings.model";
import GuestsModel, { Guest } from "../models/guests.model";
import NotificationsModel, {
  Notification,
  OPENS,
} from "../models/notifications.model";
import { sendEmail } from "./email";
import { Language } from "./locale";
import { Values, fill, getMessage } from "./messageTemplates";

type Opens = { screen: (typeof OPENS)[number]; id?: string };
type Recipient = { guestId?: Types.ObjectId | null; name: string; email: string };

const MAX_EMAIL_ATTEMPTS = 5;

const locale = (language: Language) => (language === "ar" ? "ar-EG" : "en-GB");

export const formatDay = (day: string, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));

const formatClock = (time: string, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  }).format(new Date(`2000-01-01T${time}:00Z`));

export const formatMoment = (at: Date, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Cairo",
  }).format(at);

export const formatMoney = (amount: number, language: Language) =>
  language === "ar"
    ? `${amount.toLocaleString("ar-EG")} جنيه`
    : `EGP ${amount.toLocaleString("en-US")}`;

const save = async (notification: Partial<Notification>) => {
  try {
    await NotificationsModel.create(notification);
  } catch (err) {
    // Already sent for this event.
    if ((err as { code?: number }).code !== 11000) throw err;
  }
};

// Adds the message to the guest's list in the app and queues its email,
// following the dashboard's switches and the guest's own.
const notify = async (
  key: MessageKey,
  eventId: string,
  recipient: Recipient,
  values: (language: Language) => Values,
  opens: Opens,
) => {
  if (await NotificationsModel.exists({ eventId })) return;
  const guest = recipient.guestId
    ? await GuestsModel.findById(recipient.guestId)
    : null;
  if (recipient.guestId && !guest) return;
  const message = await getMessage(key);
  const wants =
    message.group === "always" ||
    guest?.notifications?.[message.group] !== false;
  const inApp = Boolean(guest && wants && message.app?.on);
  const to = guest?.email ?? recipient.email;
  const byEmail = Boolean(
    to && wants && message.email?.on && guest?.notifications?.email !== false,
  );
  if (!inApp && !byEmail) return;
  const language: Language = guest?.language ?? "en";
  const filled = { "Guest name": recipient.name, ...values(language) };
  await save({
    guestId: guest?._id,
    key,
    eventId,
    title: message.app ? fill(message.app.title[language], filled) : "",
    body: message.app ? fill(message.app.body[language], filled) : "",
    opens,
    inApp,
    email:
      byEmail && message.email
        ? {
            to,
            subject: fill(message.email.subject[language], filled),
            body: fill(message.email.body[language], filled),
            status: "waiting",
            attempts: 0,
            nextAt: new Date(),
          }
        : { status: "none", attempts: 0 },
  } as Partial<Notification>);
};

// A message that fails must never undo the booking it is about.
const safely = async (key: MessageKey, work: Promise<void>) => {
  try {
    await work;
  } catch (err) {
    console.error(`Failed to prepare the "${key}" message:`, err);
  }
};

const recipientOf = (booking: Booking | CarBooking): Recipient => ({
  guestId: booking.guestId,
  name: booking.guestName,
  email: booking.guestEmail,
});

const stayValues =
  (booking: Booking, extra?: (language: Language) => Values) =>
  (language: Language): Values => ({
    "Booking no.": booking.number,
    Apartment: booking.apartmentTitle?.[language] ?? "",
    "Check-in date": formatDay(booking.checkIn, language),
    "Check-in time": formatClock(booking.checkInTime, language),
    "Check-out date": formatDay(booking.checkOut, language),
    "Check-out time": formatClock(booking.checkOutTime, language),
    ...extra?.(language),
  });

// "event" tells apart messages that a booking can get more than once.
export const notifyStay = (
  key: MessageKey,
  booking: Booking,
  {
    event = "",
    screen = "booking",
    values,
  }: {
    event?: string;
    screen?: Opens["screen"];
    values?: (language: Language) => Values;
  } = {},
) =>
  safely(
    key,
    notify(
      key,
      `${key}:${booking.id}:${event}`,
      recipientOf(booking),
      stayValues(booking, values),
      { screen, id: booking.id },
    ),
  );

export const notifyRental = (
  key: MessageKey,
  booking: CarBooking,
  {
    event = "",
    values,
  }: { event?: string; values?: (language: Language) => Values } = {},
) =>
  safely(
    key,
    notify(
      key,
      `${key}:${booking.id}:${event}`,
      recipientOf(booking),
      (language) => ({
        "Booking no.": booking.number,
        Car: booking.carName?.[language] ?? "",
        "Pick-up time": formatMoment(booking.pickUpAt, language),
        "Drop-off time": formatMoment(booking.dropOffAt, language),
        ...values?.(language),
      }),
      { screen: "car_booking", id: booking.id },
    ),
  );

export const notifyId = (
  key: "id_accepted" | "id_declined",
  guest: Guest,
  uploadedAt: Date,
  reason = "",
) =>
  safely(
    key,
    notify(
      key,
      `${key}:${guest.id}:${uploadedAt.getTime()}`,
      { guestId: guest._id, name: guest.fullName, email: guest.email },
      () => ({ Reason: reason }),
      { screen: "id" },
    ),
  );

// Sends the queued emails. One is claimed at a time, so two servers never send
// the same one. After a failure it is tried again later, 5 times in all.
export const sendWaitingEmails = async (limit = 50) => {
  for (let count = 0; count < limit; count += 1) {
    const now = Date.now();
    const next = await NotificationsModel.findOneAndUpdate(
      { "email.status": "waiting", "email.nextAt": { $lte: new Date(now) } },
      {
        $inc: { "email.attempts": 1 },
        // If the server stops now, another run takes it after 10 minutes.
        $set: { "email.nextAt": new Date(now + 10 * 60_000) },
      },
      { sort: { "email.nextAt": 1 }, returnDocument: "after" },
    );
    if (!next?.email) return;
    const { to, subject, body, attempts } = next.email;
    let status: "sent" | "waiting" | "failed" = "sent";
    try {
      await sendEmail(to!, subject!, body!);
    } catch {
      // sendEmail has already logged why.
      status = attempts >= MAX_EMAIL_ATTEMPTS ? "failed" : "waiting";
    }
    await NotificationsModel.updateOne(
      { _id: next._id },
      { $set: { "email.status": status } },
    );
  }
};

export const checkOpens = async ({ screen, id }: Opens) =>
  screen !== "apartment" ||
  Boolean(
    id &&
      Types.ObjectId.isValid(id) &&
      (await ApartmentsModel.exists({ _id: id })),
  );
