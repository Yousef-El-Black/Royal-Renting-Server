import { Schema, model, InferSchemaType } from "mongoose";

const text = { ar: String, en: String };

// Only what was changed in the dashboard. The rest is in config/messages.ts.
const MessageTemplatesSchema = new Schema(
  {
    // The key of the message, such as "booking_confirmed".
    _id: { type: String, required: true },
    app: { on: Boolean, title: text, body: text },
    email: { on: Boolean, subject: text, body: text },
  },
  { timestamps: true },
);

export type MessageTemplate = InferSchemaType<typeof MessageTemplatesSchema>;

export default model("MessageTemplates", MessageTemplatesSchema);
