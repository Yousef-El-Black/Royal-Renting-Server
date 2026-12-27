import { Schema, model } from "mongoose";

// One document per account, so the resend and daily limits can be enforced
// atomically by the unique index on "key".
const SignInCodesSchema = new Schema({
  key: { type: String, required: true, unique: true },
  codeHash: { type: String, required: true },
  expiresAt: { type: Date, required: true },
  attempts: { type: Number, default: 0 },
  lastSentAt: { type: Date, required: true },
  sentCount: { type: Number, default: 0 },
  windowStartedAt: { type: Date, required: true, expires: "24h" },
});

export default model("SignInCodes", SignInCodesSchema);
