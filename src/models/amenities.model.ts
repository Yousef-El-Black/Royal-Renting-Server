import { Schema, model } from "mongoose";

const AmenitiesSchema = new Schema(
  {
    name: {
      ar: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },
    icon: { type: String, trim: true, default: "" },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("Amenities", AmenitiesSchema);
