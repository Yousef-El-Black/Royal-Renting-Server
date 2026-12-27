import { Schema, model } from "mongoose";

// One document for each taken night of an apartment. The unique index is what
// makes booking the same night twice impossible, even at the same moment.
const NightsSchema = new Schema({
  apartmentId: { type: Schema.Types.ObjectId, required: true },
  night: { type: String, required: true },
  // The booking, change request or block that took the night.
  holderId: { type: Schema.Types.ObjectId, required: true, index: true },
  // Set while waiting for payment. The night is free again after this time.
  expiresAt: { type: Date, expires: 0 },
});

NightsSchema.index({ apartmentId: 1, night: 1 }, { unique: true });

export default model("Nights", NightsSchema);
