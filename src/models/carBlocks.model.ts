import { Schema, model } from "mongoose";

export const CAR_BLOCK_REASONS = [
  "maintenance",
  "outside_booking",
  "other",
] as const;

const CarBlocksSchema = new Schema(
  {
    carId: {
      type: Schema.Types.ObjectId,
      ref: "Cars",
      required: true,
      index: true,
    },
    // Days as "YYYY-MM-DD". The car is free again on "to".
    from: { type: String, required: true },
    to: { type: String, required: true },
    reason: { type: String, enum: CAR_BLOCK_REASONS, required: true },
    note: { type: String, trim: true, default: "" },
    createdBy: String,
  },
  { timestamps: true },
);

export default model("CarBlocks", CarBlocksSchema);
