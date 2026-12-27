import { Schema, model } from "mongoose";

const ApartmentsSchema: Schema = new Schema(
  {
    longitude: { type: Number, required: true },
    latitude: { type: Number, required: true },
    reviews: { type: [Schema.Types.ObjectId], ref: "Reviews" },
    area: { type: Number, required: true },
    guestCapacity: { type: Number, required: true },
    baths: { type: Number, required: true },
    bedrooms: { type: Number, required: true },
    price: { type: Number, required: true },
    details: {
      type: [
        {
          _id: { type: Schema.Types.ObjectId, auto: true },
          lang: { type: String, required: true, trim: true, default: "en" },
          title: String,
          about: String,
          address: { type: String, required: true },
          amenities: { type: [String], default: [] },
          rules: { type: [String], default: [] },
        },
      ],
    },
  },
  { timestamps: true },
);

export default model("Apartments", ApartmentsSchema);
