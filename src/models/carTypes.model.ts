import { Schema, model } from "mongoose";
import { localTextField } from "./localText";

// Sedan, SUV and so on. The app shows them as filters.
const CarTypesSchema = new Schema(
  {
    name: { ...localTextField, required: true },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("CarTypes", CarTypesSchema);
