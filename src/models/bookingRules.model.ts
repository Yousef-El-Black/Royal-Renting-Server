import { Schema, model, InferSchemaType } from "mongoose";

export const ON_REQUEST = ["on_request", "not_available"] as const;

// "Times and rules" in the app dashboard. One document holds them all.
const BookingRulesSchema = new Schema(
  {
    _id: { type: String, default: "rules" },
    checkInTime: { type: String, default: "14:00" },
    checkOutTime: { type: String, default: "12:00" },
    // What the app tells guests. Staff arrange it with them.
    earlyCheckIn: { type: String, enum: ON_REQUEST, default: "on_request" },
    lateCheckOut: { type: String, enum: ON_REQUEST, default: "on_request" },
    guideHoursBefore: { type: Number, default: 24 },
    minStay: { type: Number, default: 1 },
    maxStay: { type: Number, default: 90 },
    maxDaysAhead: { type: Number, default: 365 },
    paymentMinutes: { type: Number, default: 30 },
    serviceFee: { type: Number, default: 0 },
    freeCancelHours: { type: Number, default: 48 },
    lateCancelNights: { type: Number, default: 1 },
    // When off, cancelling a paid booking waits for approval.
    autoRefund: { type: Boolean, default: false },
    // Working days that guests are told a refund takes.
    refundDaysFrom: { type: Number, default: 5 },
    refundDaysTo: { type: Number, default: 10 },
    changeHours: { type: Number, default: 48 },
    // Time on the check-out day until which a stay can be extended.
    extendUntilTime: { type: String, default: "10:00" },
    autoApproveExtensions: { type: Boolean, default: false },

    // Opens the check-in guide only after the guest's ID is accepted.
    requireId: { type: Boolean, default: true },
    // How long guests are told the review of their ID takes.
    idReviewHours: { type: Number, default: 1 },
    // The same time twice means all day.
    supportFrom: { type: String, default: "00:00" },
    supportTo: { type: String, default: "00:00" },
    // Publishes reviews of 4 stars and up without waiting for staff.
    autoPublishReviews: { type: Boolean, default: false },

    // Hours before arrival. An empty list turns the reminder off.
    arrivalReminderHours: { type: [Number], default: [24, 3] },
    checkoutReminderTime: { type: String, default: "09:00" },
    reviewRequestDays: { type: Number, default: 1 },

    carMinDays: { type: Number, default: 1 },
    carHoursFrom: { type: String, default: "08:00" },
    // "00:00" means midnight.
    carHoursTo: { type: String, default: "00:00" },
    airportFee: { type: Number, default: 600 },
    driverDetailsHours: { type: Number, default: 2 },
    carFreeCancelHours: { type: Number, default: 24 },
    carLateCancelDays: { type: Number, default: 1 },
  },
  { timestamps: true },
);

export type BookingRules = InferSchemaType<typeof BookingRulesSchema>;

const BookingRulesModel = model("BookingRules", BookingRulesSchema);

export const getRules = async () =>
  (await BookingRulesModel.findById("rules")) ?? new BookingRulesModel();

export default BookingRulesModel;
