import { Schema, model } from "mongoose";

// All reserved periods of one car or one driver. They share a document because
// MongoDB changes a document in one step, so two overlapping periods can't be
// added at the same moment.
const SchedulesSchema = new Schema({
  // The car or the driver.
  _id: { type: Schema.Types.ObjectId, required: true },
  periods: [
    {
      _id: false,
      // The car booking or block that reserved the period.
      holderId: { type: Schema.Types.ObjectId, required: true },
      from: { type: Date, required: true },
      to: { type: Date, required: true },
      // Set while waiting for payment. The period is free after this time.
      expiresAt: { type: Date, default: null },
    },
  ],
});

export default model("Schedules", SchedulesSchema);
