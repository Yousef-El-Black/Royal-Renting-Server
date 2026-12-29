import { Schema, model } from "mongoose";

export const BLOCK_REASONS = [
  "maintenance",
  "website_booking",
  "owner_stay",
  "other",
] as const;

const BlocksSchema = new Schema(
  {
    apartmentId: {
      type: Schema.Types.ObjectId,
      ref: "Apartments",
      required: true,
      index: true,
    },
    from: { type: String, required: true },
    // The day the apartment is free again, like a check-out date.
    to: { type: String, required: true },
    reason: { type: String, enum: BLOCK_REASONS, required: true },
    note: { type: String, trim: true, default: "" },
    createdBy: String,
  },
  { timestamps: true },
);

export default model("Blocks", BlocksSchema);
