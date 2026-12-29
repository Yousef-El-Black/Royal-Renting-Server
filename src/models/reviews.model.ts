import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { localTextField } from "./localText";

// "What did you like?" in the app.
export const LIKED = [
  "cleanliness",
  "location",
  "quietness",
  "communication",
  "appliances",
] as const;

const ReviewsSchema = new Schema(
  {
    // One review for each stay.
    bookingId: {
      type: Schema.Types.ObjectId,
      ref: "Bookings",
      required: true,
      unique: true,
    },
    apartmentId: {
      type: Schema.Types.ObjectId,
      ref: "Apartments",
      required: true,
      index: true,
    },
    guestId: {
      type: Schema.Types.ObjectId,
      ref: "Guests",
      required: true,
      index: true,
    },
    guestName: { type: String, required: true },
    apartmentTitle: localTextField,
    rating: { type: Number, min: 1, max: 5, required: true },
    liked: [{ type: String, enum: LIKED }],
    text: { type: String, trim: true, default: "" },
    photoIds: [Schema.Types.ObjectId],
    status: {
      type: String,
      enum: ["pending", "published", "hidden"],
      default: "pending",
    },
    reply: { type: String, trim: true, default: "" },
  },
  { timestamps: true },
);

ReviewsSchema.index({ status: 1, _id: -1 });

export type Review = HydratedDocument<InferSchemaType<typeof ReviewsSchema>>;

export default model("Reviews", ReviewsSchema);
