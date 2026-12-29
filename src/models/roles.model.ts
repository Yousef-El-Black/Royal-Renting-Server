import { Schema, model } from "mongoose";
import { PERMISSIONS } from "../config/roles";

// Roles added in the dashboard, next to the four in config/roles.ts.
const RolesSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, unique: true },
    permissions: [{ type: String, enum: PERMISSIONS }],
  },
  { timestamps: true },
);

export default model("Roles", RolesSchema);
