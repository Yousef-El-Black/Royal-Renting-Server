import { z } from "zod";
import { closeDatabase, updateTables } from "../db";
import { passwordLink } from "../utils/email";
import { hasActiveAdmin, saveFirstAdmin } from "../utils/firstAdmin";
import {
  INVITE_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";

// Creates the first system admin, who then invites everyone else.
const main = async () => {
  const email = z.email().parse(process.argv[2]?.trim().toLowerCase());
  const name = process.argv.slice(3).join(" ").trim() || "System admin";
  await updateTables();
  if (await hasActiveAdmin()) {
    throw new Error("There is already an active system admin");
  }
  const staff = await saveFirstAdmin(email, name);
  const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
  console.log(`Admin ${email} is ready. Choose a password within 7 days here:`);
  console.log(passwordLink(token));
};

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase());
