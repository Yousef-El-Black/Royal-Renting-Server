import { Schema, model } from "mongoose";

// The "Change log" of "Times and rules".
const RuleChangesSchema = new Schema({
  at: { type: Date, required: true },
  staffName: { type: String, required: true },
  changes: [
    {
      _id: false,
      rule: { type: String, required: true },
      from: Schema.Types.Mixed,
      to: Schema.Types.Mixed,
    },
  ],
});

export default model("RuleChanges", RuleChangesSchema);
