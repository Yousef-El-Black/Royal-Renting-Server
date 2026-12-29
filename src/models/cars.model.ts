import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

const translated = {
  ar: { type: String, trim: true, default: "" },
  en: { type: String, trim: true, default: "" },
};

// Each document is one real car, so it can have one rental at a time.
const CarsSchema = new Schema(
  {
    name: translated,
    // A short line such as "Luxury sedan".
    description: translated,
    color: translated,
    typeId: {
      type: Schema.Types.ObjectId,
      ref: "CarTypes",
      required: true,
      index: true,
    },
    modelYear: { type: Number, required: true },
    seats: { type: Number, required: true },
    gearbox: {
      type: String,
      enum: ["automatic", "manual"],
      default: "automatic",
    },
    airConditioning: { type: Boolean, default: true },
    // Private: guests see it shortly before pick-up.
    plate: { type: String, trim: true, default: "" },

    // Whole EGP per day. An empty price means the service isn't offered.
    priceWithDriver: Number,
    priceSelfDrive: Number,
    // "Price includes": insurance, delivery, daily distance.
    includes: [{ _id: false, ...translated }],

    // The first photo is the cover.
    photoIds: [Schema.Types.ObjectId],
    visible: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);

export type Car = HydratedDocument<InferSchemaType<typeof CarsSchema>>;

export default model("Cars", CarsSchema);
