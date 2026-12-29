import { Schema, model } from "mongoose";

// Sedan, SUV and so on. The app shows them as filters.
const CarTypesSchema = new Schema(
  {
    name: {
      ar: { type: String, required: true, trim: true },
      en: { type: String, required: true, trim: true },
    },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("CarTypes", CarTypesSchema);
