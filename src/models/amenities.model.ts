import { Schema, model } from "mongoose";
import { localTextField } from "./localText";

const AmenitiesSchema = new Schema(
  {
    name: { ...localTextField, required: true },
    icon: { type: String, trim: true, default: "" },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("Amenities", AmenitiesSchema);
