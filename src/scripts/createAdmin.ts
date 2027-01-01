import { z } from "zod";
import { closeDatabase, updateTables } from "../db";
import { exists, findOne, upsert } from "../db/queries";
import StaffTable from "../models/staff.model";
import { passwordLink } from "../utils/email";
import {
  INVITE_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";

// Creates the first system admin, who then invites everyone else.
const main = async () => {
  const email = z.email().parse(process.argv[2]?.trim().toLowerCase());
  const name = process.argv.slice(3).join(" ").trim() || "System admin";
  await updateTables();
  if (await exists(StaffTable, { role: "system_admin", status: "active" })) {
    throw new Error("There is already an active system admin");
  }
  const admin = {
    name,
    role: "system_admin",
    status: "invited" as const,
  };
  await upsert(StaffTable, { email, ...admin }, admin);
  const staff = await findOne(StaffTable, { email });
  const token = await createPasswordToken(staff!, INVITE_TTL_SECONDS);
  console.log(`Admin ${email} is ready. Choose a password within 7 days here:`);
  console.log(passwordLink(token));
};

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
