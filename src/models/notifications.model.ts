import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

// What a tap on the notification opens in the app.
export const OPENS = [
  "home",
  "booking",
  "guide",
  "review",
  "car_booking",
  "id",
  "search",
  "apartment",
  "cars",
] as const;

// Everything sent to a guest. "inApp" ones are listed in the app, and an
// "email" is sent by the job that runs every minute.
const NotificationsSchema = new Schema(
  {
    // Empty for a booking that staff added by phone, which gets emails only.
    guestId: { type: Schema.Types.ObjectId, ref: "Guests" },
    key: { type: String, required: true },
    // The same event always has the same value, so it is never sent twice.
    eventId: { type: String, required: true, unique: true },
    title: { type: String, default: "" },
    body: { type: String, default: "" },
    opens: {
      screen: { type: String, enum: OPENS, default: "home" },
      id: String,
    },
    inApp: { type: Boolean, required: true },
    readAt: { type: Date, default: null },
    email: {
      to: String,
      subject: String,
      body: String,
      status: { type: String, enum: ["none", "waiting", "sent", "failed"] },
      attempts: { type: Number, default: 0 },
      nextAt: Date,
    },
  },
  { timestamps: true },
);

NotificationsSchema.index({ guestId: 1, inApp: 1, _id: -1 });
NotificationsSchema.index({ "email.status": 1, "email.nextAt": 1 });

export type Notification = HydratedDocument<
  InferSchemaType<typeof NotificationsSchema>
>;

export default model("Notifications", NotificationsSchema);
