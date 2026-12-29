import { Schema, model } from "mongoose";

// One document for each section in config/content.ts that was ever changed.
const ContentSchema = new Schema(
  {
    _id: { type: String, required: true },
    // Waiting to be published. Empty when the app shows the latest version.
    draft: Schema.Types.Mixed,
    draftBy: String,
    draftAt: Date,
    published: Schema.Types.Mixed,
    publishedBy: String,
    publishedAt: Date,
    // Only for the policies: goes up when guests must accept them again.
    version: { type: Number, default: 1 },
  },
  { minimize: false },
);

export default model("Content", ContentSchema);
