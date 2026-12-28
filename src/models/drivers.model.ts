import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

const DriversSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    // Last valid day, as "YYYY-MM-DD".
    licenceValidUntil: { type: String, required: true },
    rating: Number,
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export type Driver = HydratedDocument<InferSchemaType<typeof DriversSchema>>;

export default model("Drivers", DriversSchema);
