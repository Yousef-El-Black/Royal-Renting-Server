import ApartmentsModel from "../models/apartments.model";
import { getRules } from "../models/bookingRules.model";
import BookingsModel from "../models/bookings.model";
import CampaignsModel, { Campaign } from "../models/campaigns.model";
import CarBookingsModel from "../models/carBookings.model";
import DriversModel from "../models/drivers.model";
import GuestsModel from "../models/guests.model";
import NotificationsModel from "../models/notifications.model";
import ReviewsModel from "../models/reviews.model";
import { arrivalTime, departureTime, expireUnpaid } from "./bookings";
import { guideAvailableAt, waitsForId } from "./bookingViews";
import { notifyRental, notifyStay, sendWaitingEmails } from "./notifications";
import { addDays, cairoTime, todayInCairo } from "./pricing";
import { pickText } from "./locale";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

const beforeArrival = async () => {
  const now = Date.now();
  const today = todayInCairo();
  const { arrivalReminderHours } = await getRules();
  const bookings = await BookingsModel.find({
    status: "confirmed",
    // The guide can be set to open up to 7 days before arrival.
    checkIn: { $lte: addDays(today, 8) },
    checkOut: { $gte: today },
  });
  for (const booking of bookings) {
    const arrival = arrivalTime(booking).getTime();
    if (now >= departureTime(booking).getTime()) continue;

    const apartment = await ApartmentsModel.findById(booking.apartmentId);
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
    const leaving = await BookingsModel.find({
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
  const left = await BookingsModel.find({
    status: "confirmed",
    checkOut: {
      $lte: addDays(today, -reviewRequestDays),
      // Asking weeks later, for example after an update, would be odd.
      $gte: addDays(today, -reviewRequestDays - 3),
    },
  });
  for (const booking of left) {
    const due = departureTime(booking).getTime() + reviewRequestDays * DAY_MS;
    if (now.getTime() < due) continue;
    if (await ReviewsModel.exists({ bookingId: booking._id })) continue;
    await notifyStay("rate_stay", booking, { screen: "review" });
  }
};

const unfinished = async () => {
  await expireUnpaid();
  const now = Date.now();
  const bookings = await BookingsModel.find({
    status: "expired",
    source: "app",
    createdAt: { $lte: new Date(now - HOUR_MS), $gte: new Date(now - DAY_MS) },
  });
  for (const booking of bookings) {
    const bookedAgain = await BookingsModel.exists({
      guestId: booking.guestId,
      createdAt: { $gt: booking.createdAt },
    });
    if (!bookedAgain) await notifyStay("finish_booking", booking);
  }
};

const driverDetails = async () => {
  const now = new Date();
  const { driverDetailsHours } = await getRules();
  const bookings = await CarBookingsModel.find({
    status: "confirmed",
    driverId: { $ne: null },
    pickUpAt: { $gt: now },
    $or: [
      { detailsSentAt: { $ne: null } },
      {
        sendDetailsAutomatically: true,
        pickUpAt: {
          $lte: new Date(now.getTime() + driverDetailsHours * HOUR_MS),
        },
      },
    ],
  });
  for (const booking of bookings) {
    const driver = await DriversModel.findById(booking.driverId);
    if (!driver) continue;
    await notifyRental("driver_details", booking, {
      // A new driver is a new message.
      event: driver.id,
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
  const ids =
    audience === "selected"
      ? guestIds
      : audience === "upcoming"
        ? await BookingsModel.find({
            status: "confirmed",
            checkOut: { $gte: todayInCairo() },
            guestId: { $ne: null },
          }).distinct("guestId")
        : null;
  return {
    status: "active" as const,
    // It reaches the guests who use a language it's written in. Those with a
    // language added later read English when their own is missing.
    language:
      languages.includes("en") && !languages.includes("ar")
        ? { $ne: "ar" }
        : languages.includes("en")
          ? { $exists: true }
          : { $in: languages },
    ...(ids && { _id: { $in: ids } }),
    ...(audience === "offers" && { offersOptIn: true }),
  };
};

const sendCampaign = async (campaign: Campaign) => {
  const guests = GuestsModel.find(await audienceFilter(campaign))
    .select("language")
    .cursor();
  for await (const guest of guests) {
    const eventId = `campaign:${campaign.id}:${guest.id}`;
    await NotificationsModel.updateOne(
      { eventId },
      {
        $setOnInsert: {
          guestId: guest._id,
          key: "campaign",
          title: pickText(campaign.title, guest.language),
          body: pickText(campaign.body, guest.language),
          opens: campaign.opens,
          inApp: true,
          email: { status: "none", attempts: 0 },
        },
      },
      { upsert: true },
    );
  }
  const sentCount = await NotificationsModel.countDocuments({
    eventId: { $regex: `^campaign:${campaign.id}:` },
  });
  await CampaignsModel.updateOne(
    { _id: campaign._id },
    { $set: { status: "sent", sentCount } },
  );
};

const campaigns = async () => {
  for (;;) {
    const now = new Date();
    const campaign = await CampaignsModel.findOneAndUpdate(
      {
        $or: [
          { status: "scheduled", sendAt: { $lte: now } },
          // The server stopped in the middle. Nobody gets it twice.
          {
            status: "sending",
            startedAt: { $lte: new Date(now.getTime() - 10 * 60_000) },
          },
        ],
      },
      { $set: { status: "sending", startedAt: now } },
      { returnDocument: "after" },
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
