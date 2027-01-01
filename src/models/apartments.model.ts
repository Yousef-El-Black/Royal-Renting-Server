import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { localTextField } from "./localText";

export const PHOTO_ROOMS = [
  "living_room",
  "bedroom",
  "kitchen",
  "bathroom",
  "other",
] as const;

const ApartmentsSchema = new Schema(
  {
    // Exact position. Guests only get a rounded one before booking.
    longitude: { type: Number, required: true },
    latitude: { type: Number, required: true },
    // Size in square metres. The neighbourhood is "areaId".
    area: { type: Number, required: true },
    areaId: { type: Schema.Types.ObjectId, ref: "Areas", index: true },
    guestCapacity: { type: Number, required: true },
    baths: { type: Number, required: true },
    bedrooms: { type: Number, required: true },

    // Prices are in whole EGP per night.
    price: { type: Number, required: true },
    weekendPrice: Number,
    // Days of the week whose night costs the weekend price: 5 = Friday, 6 = Saturday.
    weekendNights: { type: [Number], default: [5, 6] },
    minStay: { type: Number, default: 1 },
    seasonalPrices: [
      {
        name: { type: String, required: true, trim: true },
        // First and last night, as "YYYY-MM-DD".
        from: { type: String, required: true },
        to: { type: String, required: true },
        price: { type: Number, required: true },
        weekendPrice: Number,
      },
    ],

    // The first photo is the cover.
    photos: [
      {
        _id: false,
        imageId: { type: Schema.Types.ObjectId, required: true },
        room: { type: String, enum: PHOTO_ROOMS, default: "other" },
        caption: localTextField,
      },
    ],
    amenityIds: [{ type: Schema.Types.ObjectId, ref: "Amenities" }],

    details: [
      {
        lang: { type: String, required: true, trim: true, default: "en" },
        title: String,
        about: String,
        // Private: guests see it after their booking is confirmed.
        address: { type: String, required: true },
        rules: { type: [String], default: [] },
      },
    ],

    // Private, except for the two times.
    checkInGuide: {
      enabled: { type: Boolean, default: true },
      wifiName: { type: String, default: "" },
      wifiPassword: { type: String, default: "" },
      // Empty means the general rules apply.
      checkInTime: String,
      checkOutTime: String,
      sendHoursBefore: Number,
    },

    visible: { type: Boolean, default: true },
    featured: { type: Boolean, default: false },
    guestFavourite: { type: Boolean, default: false },
    bookingsPaused: { type: Boolean, default: false },
    sortOrder: { type: Number, default: 0 },

    // Kept up to date by the reviews feature.
    ratingAverage: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },

    // Changes that staff saved without publishing. Guests never see them.
    draft: {
      type: new Schema(
        {
          // Only the fields that differ from the published apartment.
          changes: { type: Schema.Types.Mixed, required: true },
          savedBy: { type: String, required: true },
          savedAt: { type: Date, required: true },
        },
        { _id: false, minimize: false },
      ),
    },
  },
  { timestamps: true },
);

export type Apartment = HydratedDocument<
  InferSchemaType<typeof ApartmentsSchema>
>;

export default model("Apartments", ApartmentsSchema);
