import { Schema, model } from "mongoose";
import { localTextField } from "./localText";

const AreasSchema = new Schema(
  {
    name: { ...localTextField, required: true },
    // Shown after the area name, as in "Fifth Settlement, New Cairo".
    city: { ...localTextField, required: true },
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export default model("Areas", AreasSchema);
