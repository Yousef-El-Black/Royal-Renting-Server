import { Schema, model } from "mongoose";

// Every published text of the policies, so it's always possible to see what a
// guest had accepted when they booked.
const PolicyVersionsSchema = new Schema({
  version: { type: Number, required: true },
  policies: { type: Schema.Types.Mixed, required: true },
  publishedAt: { type: Date, required: true },
  publishedBy: String,
});

export default model("PolicyVersions", PolicyVersionsSchema);
