import { Schema, model, InferSchemaType } from "mongoose";

export const TEXT_SECTIONS = [
  "welcome",
  "home",
  "apartment",
  "booking",
  "stays",
  "cars",
  "account",
  "errors",
  "buttons",
] as const;

const words = {
  ar: { type: String, default: "" },
  en: { type: String, default: "" },
};

// Every word in the app. The list itself comes from the app, by import.
const AppTextsSchema = new Schema(
  {
    // The key in the app's code, such as "booking.continue".
    _id: { type: String, required: true },
    section: { type: String, enum: TEXT_SECTIONS, required: true },
    // Where it shows, as in "Book button" on the "Apartment page".
    name: { type: String, required: true },
    place: { type: String, default: "" },
    sortOrder: { type: Number, default: 0 },
    original: words,
    published: words,
    // Exists only while a change waits to be published.
    draft: { type: new Schema(words, { _id: false }) },
  },
  { timestamps: true },
);

export type AppText = InferSchemaType<typeof AppTextsSchema>;

export default model("AppTexts", AppTextsSchema);
