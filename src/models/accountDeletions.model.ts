import { Schema, model } from "mongoose";

// Why guests leave. It never says who.
const AccountDeletionsSchema = new Schema(
  { reason: { type: String, required: true } },
  { timestamps: true },
);

export default model("AccountDeletions", AccountDeletionsSchema);
