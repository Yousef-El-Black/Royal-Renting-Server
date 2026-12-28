import { Schema, model, InferSchemaType, HydratedDocument } from "mongoose";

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
    // A name from config/roles.ts, or the id of a role added in the dashboard.
    role: { type: String, required: true },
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
