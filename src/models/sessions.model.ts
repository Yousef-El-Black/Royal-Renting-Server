import { Schema, model } from "mongoose";

const SessionsSchema = new Schema(
  {
    accountType: { type: String, enum: ["guest", "staff"], required: true },
    accountId: { type: Schema.Types.ObjectId, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    previousTokenHash: { type: String, index: true },
    ttlSeconds: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
  },
  { timestamps: true },
);

export default model("Sessions", SessionsSchema);
