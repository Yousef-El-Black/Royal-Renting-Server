import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

export const ID_TYPES = ["national_id", "passport"] as const;

const IdDocumentsSchema = new Schema(
  {
    guestId: {
      type: Schema.Types.ObjectId,
      ref: "Guests",
      required: true,
      unique: true,
    },
    type: { type: String, enum: ID_TYPES, required: true },
    // Encrypted photos. Left out of queries unless they are asked for.
    front: { type: Buffer, required: true, select: false },
    back: { type: Buffer, select: false },
    status: {
      type: String,
      enum: ["pending", "accepted", "declined"],
      default: "pending",
    },
    declineReason: String,
    uploadedAt: { type: Date, required: true },
    decidedBy: String,
    decidedAt: Date,
  },
  { timestamps: true },
);

export type IdDocument = HydratedDocument<
  InferSchemaType<typeof IdDocumentsSchema>
>;

export default model("IdDocuments", IdDocumentsSchema);
