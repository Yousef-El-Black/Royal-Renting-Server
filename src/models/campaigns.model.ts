import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { OPENS } from "./notifications.model";

export const AUDIENCES = ["offers", "upcoming", "selected"] as const;

const text = {
  ar: { type: String, trim: true, default: "" },
  en: { type: String, trim: true, default: "" },
};

// A notification that staff write themselves.
const CampaignsSchema = new Schema(
  {
    title: text,
    body: text,
    audience: { type: String, enum: AUDIENCES, required: true },
    guestIds: [Schema.Types.ObjectId],
    opens: {
      screen: { type: String, enum: OPENS, default: "home" },
      id: String,
    },
    sendAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ["scheduled", "sending", "sent", "cancelled"],
      default: "scheduled",
    },
    startedAt: Date,
    sentCount: { type: Number, default: 0 },
    createdBy: String,
  },
  { timestamps: true },
);

CampaignsSchema.index({ status: 1, sendAt: 1 });

export type Campaign = HydratedDocument<InferSchemaType<typeof CampaignsSchema>>;

export default model("Campaigns", CampaignsSchema);
