import { Schema, model } from "mongoose";

const AreasSchema = new Schema(
  {
    name: {
      ar: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },
    // Shown after the area name, as in "Fifth Settlement, New Cairo".
    city: {
      ar: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("Areas", AreasSchema);
