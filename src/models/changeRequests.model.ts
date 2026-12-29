import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

const ChangeRequestsSchema = new Schema(
  {
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Bookings",
      required: true,
    },
    type: { type: String, enum: ["extend", "dates", "cancel"], required: true },
    status: {
      type: String,
      // "awaiting_payment" is approved, until the guest pays the difference.
      enum: ["pending", "awaiting_payment", "applied", "declined", "expired"],
      default: "pending",
    },
    // Present only while the request is open, so a booking has one at a time.
    open: Boolean,

    checkIn: String,
    checkOut: String,
    nights: [
      {
        _id: false,
        date: { type: String, required: true },
        price: { type: Number, required: true },
      },
    ],
    // What the guest pays, or gets back when negative.
    difference: { type: Number, default: 0 },

    reason: String,
    declineReason: String,
    decidedBy: String,
    decidedAt: Date,
    holdExpiresAt: Date,
  },
  { timestamps: true },
);

ChangeRequestsSchema.index(
  { bookingId: 1 },
  { unique: true, partialFilterExpression: { open: true } },
);

export type ChangeRequest = HydratedDocument<
  InferSchemaType<typeof ChangeRequestsSchema>
>;

export default model("ChangeRequests", ChangeRequestsSchema);
