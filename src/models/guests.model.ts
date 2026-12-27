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
    language: { type: String, enum: ["ar", "en"], default: "en" },
    offersOptIn: { type: Boolean, default: false },
    status: { type: String, enum: ["active", "blocked"], default: "active" },
    lastSeenAt: Date,
  },
  { timestamps: true },
);

export type Guest = HydratedDocument<InferSchemaType<typeof GuestsSchema>>;

export default model("Guests", GuestsSchema);
