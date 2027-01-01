import { z } from "zod";
import { config } from "../config";
import { exists, findOne, update, upsert } from "../db/queries";
import StaffTable from "../models/staff.model";
import { sendStaffInvite } from "./email";
import { INVITE_TTL_SECONDS, createPasswordToken } from "./staffPasswords";

export const hasActiveAdmin = () =>
  exists(StaffTable, { role: "system_admin", status: "active" });

// Saves the person as an admin who still has to choose a password.
export const saveFirstAdmin = async (email: string, name: string) => {
  const admin = {
    name,
    role: "system_admin",
    status: "invited" as const,
  };
  await upsert(StaffTable, { email, ...admin }, admin);
  return (await findOne(StaffTable, { email }))!;
};

// Hosting without a command line: the server invites ADMIN_EMAIL when it starts.
// Does nothing once an admin has joined, or while an invitation is still valid.
export const inviteFirstAdmin = async () => {
  const { email, name } = config.firstAdmin;
  if (!email) return;
  try {
    if (await hasActiveAdmin()) return;
    const address = z.email().parse(email);
    const invited = await findOne(StaffTable, { email: address });
    const expiresAt = invited?.passwordTokenExpiresAt;
    if (expiresAt && expiresAt > new Date()) return;

    const staff = await saveFirstAdmin(address, name);
    const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
    try {
      await sendStaffInvite(staff.email, staff.name, token);
    } catch (err) {
      // Nobody received this link, so the next start sends a new one.
      await update(
        StaffTable,
        { _id: staff._id },
        { passwordTokenHash: null, passwordTokenExpiresAt: null },
      );
      throw err;
    }
    console.log("The first admin's invitation was sent to ADMIN_EMAIL");
  } catch (err) {
    console.error("Could not invite the first admin:", err);
  }
};
