import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { localTextField } from "./localText";

export const PAYMENT_METHODS = [
  "card",
  "wallet",
  "cash",
  "bank_transfer",
  "instapay",
] as const;

// Each payment and refund is one line in "Payments and refunds".
export const paymentFields = {
  number: { type: String, required: true },
  amount: { type: Number, required: true },
  method: { type: String, enum: PAYMENT_METHODS },
  at: { type: Date, required: true },
  // Who recorded it, when it was paid outside the app.
  staffName: String,
};

export const refundFields = {
  number: { type: String, required: true },
  amount: { type: Number, required: true },
  // "pending" until the money has really been sent.
  status: { type: String, enum: ["pending", "done"], default: "pending" },
  createdAt: { type: Date, default: Date.now },
  doneAt: Date,
  doneBy: String,
};

const BookingsSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    source: { type: String, enum: ["app", "staff"], required: true },
    // Empty for bookings that staff enter from a phone call or WhatsApp.
    guestId: { type: Schema.Types.ObjectId, ref: "Guests", index: true },
    guestName: { type: String, required: true },
    guestPhone: { type: String, default: "" },
    guestEmail: { type: String, default: "" },

    apartmentId: {
      type: Schema.Types.ObjectId,
      ref: "Apartments",
      required: true,
      index: true,
    },
    // Copied, so an old booking still reads well if the apartment changes.
    apartmentTitle: localTextField,

    checkIn: { type: String, required: true },
    checkOut: { type: String, required: true },
    checkInTime: { type: String, required: true },
    checkOutTime: { type: String, required: true },
    adults: { type: Number, required: true },
    children: { type: Number, default: 0 },

    nights: [
      {
        _id: false,
        date: { type: String, required: true },
        price: { type: Number, required: true },
      },
    ],
    serviceFee: { type: Number, required: true },
    total: { type: Number, required: true },
    amountPaid: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS },
    payments: [paymentFields],
    refunds: [refundFields],

    status: {
      type: String,
      enum: ["awaiting_payment", "confirmed", "cancelled", "expired"],
      default: "awaiting_payment",
    },
    holdExpiresAt: Date,
    cancelledAt: Date,
    cancelReason: String,
    cancellationFee: Number,

    doorCode: String,
    // Set when staff send the guide before its normal time.
    guideSentAt: Date,
    guideOpenedAt: Date,
    appliedChangeIds: [Schema.Types.ObjectId],
    activity: [
      {
        _id: false,
        type: { type: String, required: true },
        at: { type: Date, default: Date.now },
        staffName: String,
      },
    ],
  },
  { timestamps: true },
);

BookingsSchema.index({ status: 1, checkIn: 1 });

export type Booking = HydratedDocument<InferSchemaType<typeof BookingsSchema>>;

export default model("Bookings", BookingsSchema);
