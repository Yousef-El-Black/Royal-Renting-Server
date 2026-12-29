import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

const GuestsSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    fullName: { type: String, trim: true, default: "" },
    phone: { type: String, trim: true, default: "" },
    nationality: { type: String, trim: true, default: "" },
    // A two-letter code, such as "ar".
    language: { type: String, default: "en" },
    offersOptIn: { type: Boolean, default: false },
    // The switches in the app's notification settings.
    notifications: {
      bookingUpdates: { type: Boolean, default: true },
      checkInReminder: { type: Boolean, default: true },
      checkInGuide: { type: Boolean, default: true },
      email: { type: Boolean, default: true },
    },
    status: { type: String, enum: ["active", "blocked"], default: "active" },
    // The version of the policies the guest accepted last.
    policiesVersion: { type: Number, default: 0 },
    policiesAcceptedAt: Date,
    photoId: Schema.Types.ObjectId,
    // Written by staff, never shown to the guest.
    notes: { type: String, trim: true, default: "" },
    lastSeenAt: Date,
  },
  { timestamps: true },
);

export type Guest = HydratedDocument<InferSchemaType<typeof GuestsSchema>>;

export default model("Guests", GuestsSchema);
