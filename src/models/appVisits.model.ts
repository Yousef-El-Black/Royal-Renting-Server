import { Schema, model } from "mongoose";

export const PLATFORMS = ["ios", "android"] as const;

// One document for each phone and day. "deviceId" is a random value that the
// app makes, so it says nothing about who the guest is.
const AppVisitsSchema = new Schema({
  deviceId: { type: String, required: true },
  day: { type: String, required: true },
  platform: { type: String, enum: PLATFORMS, required: true },
  // Opened the page of an apartment or a car.
  viewed: { type: Boolean, default: false },
});

AppVisitsSchema.index({ day: 1, deviceId: 1 }, { unique: true });

export default model("AppVisits", AppVisitsSchema);
