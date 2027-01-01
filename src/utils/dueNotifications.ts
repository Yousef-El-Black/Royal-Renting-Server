import {
  and,
  asc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  like,
  lte,
  ne,
  or,
} from "drizzle-orm";
import { db } from "../db";
import {
  change,
  count,
  exists,
  filled,
  find,
  findById,
  update,
} from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import { getRules } from "../models/bookingRules.model";
import BookingsTable from "../models/bookings.model";
import CampaignsTable, { Campaign } from "../models/campaigns.model";
import CarBookingsTable from "../models/carBookings.model";
import DriversTable from "../models/drivers.model";
import GuestsTable from "../models/guests.model";
import NotificationsTable from "../models/notifications.model";
import ReviewsTable from "../models/reviews.model";
import { arrivalTime, departureTime, expireUnpaid } from "./bookings";
import { guideAvailableAt, waitsForId } from "./bookingViews";
import { removeExpired } from "./expired";
import { notifyRental, notifyStay, sendWaitingEmails } from "./notifications";
import { addDays, cairoTime, todayInCairo } from "./pricing";
import { pickText } from "./locale";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const beforeArrival = async () => {
  const now = Date.now();
  const today = todayInCairo();
  const { arrivalReminderHours } = await getRules();
  const bookings = await find(BookingsTable, [
    { status: "confirmed" },
    // The guide can be set to open up to 7 days before arrival.
    lte(BookingsTable.checkIn, addDays(today, 8)),
    gte(BookingsTable.checkOut, today),
  ]);
  for (const booking of bookings) {
    const arrival = arrivalTime(booking).getTime();
    if (now >= departureTime(booking).getTime()) continue;

    const apartment = await findById(ApartmentsTable, booking.apartmentId);
    const guideDue = await guideAvailableAt(booking, apartment);
    if (
      apartment?.checkInGuide?.enabled !== false &&
      guideDue.getTime() <= now &&
      !(await waitsForId(booking))
    ) {
      await notifyStay("guide_ready", booking, {
        event: booking.checkIn,
        screen: "guide",
      });
    }

    // Only the reminder closest to arrival, and none that was already late
    // when the guest booked.
    const due = [...arrivalReminderHours]
      .sort((a, b) => a - b)
      .find((hours) => arrival - hours * HOUR_MS <= now);
    if (
      due !== undefined &&
      now < arrival &&
      booking.createdAt.getTime() < arrival - due * HOUR_MS
    ) {
      await notifyStay("arrival_reminder", booking, {
        event: `${booking.checkIn}:${due}`,
      });
    }
  }
};

const aroundDeparture = async () => {
  const now = new Date();
  const today = todayInCairo();
  const { checkoutReminderTime, reviewRequestDays } = await getRules();
  if (now >= cairoTime(today, checkoutReminderTime)) {
    const leaving = await find(BookingsTable, {
      status: "confirmed",
      checkOut: today,
    });
    for (const booking of leaving) {
      if (now >= departureTime(booking)) continue;
      await notifyStay("checkout_reminder", booking, {
        event: booking.checkOut,
      });
    }
  }
  const left = await find(BookingsTable, [
    { status: "confirmed" },
    lte(BookingsTable.checkOut, addDays(today, -reviewRequestDays)),
    // Asking weeks later, for example after an update, would be odd.
    gte(BookingsTable.checkOut, addDays(today, -reviewRequestDays - 3)),
  ]);
  for (const booking of left) {
    const due = departureTime(booking).getTime() + reviewRequestDays * DAY_MS;
    if (now.getTime() < due) continue;
    if (await exists(ReviewsTable, { bookingId: booking._id })) continue;
    await notifyStay("rate_stay", booking, { screen: "review" });
  }
};

const unfinished = async () => {
  await expireUnpaid();
  const now = Date.now();
  const bookings = await find(BookingsTable, [
    { status: "expired", source: "app" },
    lte(BookingsTable.createdAt, new Date(now - HOUR_MS)),
    gte(BookingsTable.createdAt, new Date(now - DAY_MS)),
  ]);
  for (const booking of bookings) {
    const bookedAgain = await exists(BookingsTable, [
      { guestId: booking.guestId },
      gt(BookingsTable.createdAt, booking.createdAt),
    ]);
    if (!bookedAgain) await notifyStay("finish_booking", booking);
  }
};

const driverDetails = async () => {
  const now = new Date();
  const { driverDetailsHours } = await getRules();
  const bookings = await find(CarBookingsTable, [
    { status: "confirmed" },
    isNotNull(CarBookingsTable.driverId),
    gt(CarBookingsTable.pickUpAt, now),
    or(
      isNotNull(CarBookingsTable.detailsSentAt),
      and(
        eq(CarBookingsTable.sendDetailsAutomatically, true),
        lte(
          CarBookingsTable.pickUpAt,
          new Date(now.getTime() + driverDetailsHours * HOUR_MS),
        ),
      ),
    ),
  ]);
  for (const booking of bookings) {
    const driver = await findById(DriversTable, booking.driverId);
    if (!driver) continue;
    await notifyRental("driver_details", booking, {
      // A new driver is a new message.
      event: driver._id,
      values: () => ({ Driver: driver.name }),
    });
  }
};

export const audienceFilter = async ({
  audience,
  guestIds,
  title,
}: Pick<Campaign, "audience" | "guestIds" | "title">) => {
  const languages = Object.keys(title ?? {}).filter((lang) => title?.[lang]);
  const upcoming = async () => {
    const bookings = await find(BookingsTable, [
      { status: "confirmed" },
      gte(BookingsTable.checkOut, todayInCairo()),
    ]);
    return filled(bookings.map(({ guestId }) => guestId));
  };
  const ids =
    audience === "selected"
      ? guestIds
      : audience === "upcoming"
        ? await upcoming()
        : null;
  return [
    eq(GuestsTable.status, "active"),
    // It reaches the guests who use a language it's written in. Those with a
    // language added later read English when their own is missing.
    languages.includes("en")
      ? languages.includes("ar")
        ? undefined
        : ne(GuestsTable.language, "ar")
      : inArray(GuestsTable.language, languages),
    ids ? inArray(GuestsTable._id, ids) : undefined,
    audience === "offers" ? eq(GuestsTable.offersOptIn, true) : undefined,
  ];
};

const GUESTS_AT_ONCE = 500;

const sendCampaign = async (campaign: Campaign) => {
  const audience = await audienceFilter(campaign);
  for (let last = ""; ;) {
    const guests = await find(
      GuestsTable,
      [...audience, gt(GuestsTable._id, last)],
      { orderBy: [asc(GuestsTable._id)], limit: GUESTS_AT_ONCE },
    );
    if (!guests.length) break;
    await db
      .insert(NotificationsTable)
      .ignore()
      .values(
        guests.map((guest) => ({
          guestId: guest._id,
          key: "campaign",
          eventId: `campaign:${campaign._id}:${guest._id}`,
          title: pickText(campaign.title, guest.language),
          body: pickText(campaign.body, guest.language),
          opens: campaign.opens,
          inApp: true,
        })),
      );
    last = guests[guests.length - 1]._id;
  }
  const sentCount = await count(
    NotificationsTable,
    like(NotificationsTable.eventId, `campaign:${campaign._id}:%`),
  );
  await update(
    CampaignsTable,
    { _id: campaign._id },
    { status: "sent", sentCount },
  );
};

const campaigns = async () => {
  for (;;) {
    const now = new Date();
    const campaign = await change(
      CampaignsTable,
      or(
        and(
          eq(CampaignsTable.status, "scheduled"),
          lte(CampaignsTable.sendAt, now),
        ),
        // The server stopped in the middle. Nobody gets it twice.
        and(
          eq(CampaignsTable.status, "sending"),
          lte(CampaignsTable.startedAt, new Date(now.getTime() - 10 * 60_000)),
        ),
      ),
      { status: "sending", startedAt: now },
    );
    if (!campaign) return;
    await sendCampaign(campaign);
  }
};

// Everything that is due now. Running it twice sends nothing twice.
export const sendDueNotifications = async () => {
  for (const job of [
    beforeArrival,
    aroundDeparture,
    unfinished,
    driverDetails,
    campaigns,
    removeExpired,
    sendWaitingEmails,
  ]) {
    try {
      await job();
    } catch (err) {
      console.error(`The "${job.name}" job failed:`, err);
    }
  }
};

export const startNotifications = () => {
  let running = false;
  setInterval(async () => {
    if (running) return;
    running = true;
    await sendDueNotifications();
    running = false;
  }, 60_000);
};
