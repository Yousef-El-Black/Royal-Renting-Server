import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";
import { STAFF_ROLES } from "../config/roles";

const StaffSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      lowercase: true,
    },
    role: { type: String, enum: STAFF_ROLES, required: true },
    status: {
      type: String,
      enum: ["invited", "active", "disabled"],
      default: "invited",
    },
    passwordHash: { type: String, select: false },
    // One-time link used to accept an invitation or reset a password.
    passwordTokenHash: { type: String, select: false },
    passwordTokenExpiresAt: { type: Date, select: false },
    lastSignInAt: Date,
  },
  { timestamps: true },
);

export type Staff = HydratedDocument<InferSchemaType<typeof StaffSchema>>;

export default model("Staff", StaffSchema);
