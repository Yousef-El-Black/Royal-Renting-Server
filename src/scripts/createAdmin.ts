import mongoose from "mongoose";
import { z } from "zod";
import { config } from "../config";
import StaffModel from "../models/staff.model";
import {
  INVITE_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";

// Creates the first system admin, who then invites everyone else.
const main = async () => {
  const email = z.email().parse(process.argv[2]?.trim().toLowerCase());
  const name = process.argv.slice(3).join(" ").trim() || "System admin";
  await mongoose.connect(config.dbUri);
  if (await StaffModel.exists({ role: "system_admin", status: "active" })) {
    throw new Error("There is already an active system admin");
  }
  const staff = await StaffModel.findOneAndUpdate(
    { email },
    { $set: { name, role: "system_admin", status: "invited" } },
    { upsert: true, returnDocument: "after" },
  );
  const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
  console.log(`Admin ${email} is ready. Choose a password within 7 days with:`);
  console.log("POST /api/auth/staff/set-password");
  console.log(JSON.stringify({ token, password: "<your password>" }));
};

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
