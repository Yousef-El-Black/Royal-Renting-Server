import { asc, lte } from "drizzle-orm";
import { MessageKey } from "../config/messages";
import {
  change,
  create,
  exists,
  findById,
  isDuplicate,
  update,
} from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import { Booking } from "../models/bookings.model";
import { CarBooking } from "../models/carBookings.model";
import GuestsTable, { Guest } from "../models/guests.model";
import NotificationsTable, {
  NewNotification,
  Opens,
} from "../models/notifications.model";
import { sendEmail } from "./email";
import { formatClock, formatDay, formatMoment } from "./format";
import { Language, LocalText, commonLanguage, pickText } from "./locale";
import { isId } from "./objectId";
import { Values, fill, getMessage } from "./messageTemplates";

type Recipient = {
  guestId?: string | null;
  name: string;
  email: string;
};

const MAX_EMAIL_ATTEMPTS = 5;

const save = async (notification: NewNotification) => {
  try {
    await create(NotificationsTable, notification);
  } catch (err) {
    // Already sent for this event.
    if (!isDuplicate(err)) throw err;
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
  if (await exists(NotificationsTable, { eventId })) return;
  const guest = recipient.guestId
    ? await findById(GuestsTable, recipient.guestId)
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
  // Each of the two is written, dates included, in one language.
  const write = (first: LocalText, second: LocalText) => {
    const used = commonLanguage(language, first, second);
    const filled = { "Guest name": recipient.name, ...values(used) };
    return [first, second].map((text) => fill(text[used] ?? "", filled));
  };
  const [title, body] = message.app
    ? write(message.app.title, message.app.body)
    : ["", ""];
  const [subject, text] = message.email
    ? write(message.email.subject, message.email.body)
    : ["", ""];
  await save({
    guestId: guest?._id,
    key,
    eventId,
    title,
    body,
    opens,
    inApp,
    ...(byEmail && {
      emailStatus: "waiting",
      emailTo: to,
      emailSubject: subject,
      emailBody: text,
      emailNextAt: new Date(),
    }),
  });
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
    Apartment: pickText(booking.apartmentTitle, language),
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
      `${key}:${booking._id}:${event}`,
      recipientOf(booking),
      stayValues(booking, values),
      { screen, id: booking._id },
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
      `${key}:${booking._id}:${event}`,
      recipientOf(booking),
      (language) => ({
        "Booking no.": booking.number,
        Car: pickText(booking.carName, language),
        "Pick-up time": formatMoment(booking.pickUpAt, language),
        "Drop-off time": formatMoment(booking.dropOffAt, language),
        ...values?.(language),
      }),
      { screen: "car_booking", id: booking._id },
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
      `${key}:${guest._id}:${uploadedAt.getTime()}`,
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
    const next = await change(
      NotificationsTable,
      [
        { emailStatus: "waiting" },
        lte(NotificationsTable.emailNextAt, new Date(now)),
      ],
      (row) => ({
        emailAttempts: row.emailAttempts + 1,
        // If the server stops now, another run takes it after 10 minutes.
        emailNextAt: new Date(now + 10 * 60_000),
      }),
      [asc(NotificationsTable.emailNextAt)],
    );
    if (!next) return;
    let status: "sent" | "waiting" | "failed" = "sent";
    try {
      await sendEmail(next.emailTo!, next.emailSubject!, next.emailBody!);
    } catch {
      // sendEmail has already logged why.
      status = next.emailAttempts >= MAX_EMAIL_ATTEMPTS ? "failed" : "waiting";
    }
    await update(
      NotificationsTable,
      { _id: next._id },
      { emailStatus: status },
    );
  }
};

export const checkOpens = async ({ screen, id }: Opens) =>
  screen !== "apartment" ||
  (isId(id) && (await exists(ApartmentsTable, { _id: id })));
