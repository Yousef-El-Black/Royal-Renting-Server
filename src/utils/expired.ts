import { lte } from "drizzle-orm";
import { remove } from "../db/queries";
import NightsTable from "../models/nights.model";
import SessionsTable from "../models/sessions.model";
import SignInCodesTable from "../models/signInCodes.model";
import { removeOldPeriods } from "./schedules";

const DAY_MS = 24 * 60 * 60 * 1000;

// Deletes rows whose time ran out. Nothing counts them before that either, so
// this only keeps the tables small.
export const removeExpired = async () => {
  const now = new Date();
  await remove(NightsTable, lte(NightsTable.expiresAt, now));
  await remove(SessionsTable, lte(SessionsTable.expiresAt, now));
  await remove(
    SignInCodesTable,
    lte(SignInCodesTable.windowStartedAt, new Date(now.getTime() - DAY_MS)),
  );
  await removeOldPeriods(now);
};
