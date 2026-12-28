import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { PAYMENT_METHODS } from "./bookings.model";

export const CAR_SERVICES = ["with_driver", "self_drive"] as const;
export const PLACE_TYPES = ["apartment", "airport", "address"] as const;

const place = {
  type: { type: String, enum: PLACE_TYPES, required: true },
  text: {
    ar: { type: String, default: "" },
    en: { type: String, default: "" },
  },
};

const CarBookingsSchema = new Schema(
  {
    number: { type: String, required: true, unique: true },
    source: { type: String, enum: ["app", "staff"], required: true },
    guestId: { type: Schema.Types.ObjectId, ref: "Guests", index: true },
    guestName: { type: String, required: true },
    guestPhone: { type: String, default: "" },
    guestEmail: { type: String, default: "" },

    carId: {
      type: Schema.Types.ObjectId,
      ref: "Cars",
      required: true,
      index: true,
    },
    // Copied, so an old booking still reads well if the car changes.
    carName: { ar: String, en: String },
    service: { type: String, enum: CAR_SERVICES, required: true },
    // The apartment booking whose address the car goes to.
    apartmentBookingId: { type: Schema.Types.ObjectId, ref: "Bookings" },

    pickUpAt: { type: Date, required: true },
    dropOffAt: { type: Date, required: true },
    from: place,
    to: place,

    days: { type: Number, required: true },
    dayPrice: { type: Number, required: true },
    airportFee: { type: Number, required: true },
    total: { type: Number, required: true },
    amountPaid: { type: Number, default: 0 },
    paymentMethod: { type: String, enum: PAYMENT_METHODS },
    refunds: [
      {
        amount: { type: Number, required: true },
        status: { type: String, enum: ["pending", "done"], default: "pending" },
        createdAt: { type: Date, default: Date.now },
      },
    ],

    status: {
      type: String,
      enum: ["awaiting_payment", "confirmed", "cancelled", "expired"],
      default: "awaiting_payment",
    },
    holdExpiresAt: Date,
    cancelledAt: Date,
    cancelReason: String,
    cancellationFee: Number,
    // A guest's request to cancel a paid booking.
    cancelRequest: {
      type: new Schema(
        {
          status: {
            type: String,
            enum: ["pending", "approved", "declined"],
            default: "pending",
          },
          reason: String,
          // The terms at the moment the guest asked.
          fee: { type: Number, required: true },
          requestedAt: { type: Date, default: Date.now },
          declineReason: String,
          decidedBy: String,
          decidedAt: Date,
        },
        { _id: false },
      ),
    },

    driverId: { type: Schema.Types.ObjectId, ref: "Drivers", index: true },
    plate: { type: String, default: "" },
    // When off, the guest sees the driver only after staff send the details.
    sendDetailsAutomatically: { type: Boolean, default: true },
    detailsSentAt: Date,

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

CarBookingsSchema.index({ status: 1, pickUpAt: 1 });

export type CarBooking = HydratedDocument<
  InferSchemaType<typeof CarBookingsSchema>
>;

export default model("CarBookings", CarBookingsSchema);
