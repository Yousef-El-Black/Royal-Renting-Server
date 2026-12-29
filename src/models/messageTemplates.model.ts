import { Schema, model, InferSchemaType } from "mongoose";
import { localTextField } from "./localText";

// Only what was changed in the dashboard. The rest is in config/messages.ts.
const MessageTemplatesSchema = new Schema(
  {
    // The key of the message, such as "booking_confirmed".
    _id: { type: String, required: true },
    app: { on: Boolean, title: localTextField, body: localTextField },
    email: { on: Boolean, subject: localTextField, body: localTextField },
  },
  { timestamps: true },
);

export type MessageTemplate = InferSchemaType<typeof MessageTemplatesSchema>;

export default model("MessageTemplates", MessageTemplatesSchema);
