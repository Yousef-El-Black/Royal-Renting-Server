import {
  asc,
  gt,
  gte,
  isNotNull,
  isNull,
  lt,
  lte,
  notInArray,
  or,
} from "drizzle-orm";
import { Transaction, db } from "../db";
import {
  find,
  isDuplicate,
  matching,
  remove,
  transaction,
  update,
} from "../db/queries";
import NightsTable from "../models/nights.model";
import { HttpError } from "./httpError";

const notExpired = () =>
  or(isNull(NightsTable.expiresAt), gt(NightsTable.expiresAt, new Date()));

const between = (from: string, to: string) => [
  gte(NightsTable.night, from),
  lt(NightsTable.night, to),
  notExpired(),
];

export const takenNights = (apartmentId: string, from: string, to: string) =>
  find(NightsTable, [{ apartmentId }, ...between(from, to)], {
    orderBy: [asc(NightsTable.night)],
  });

export const busyApartments = async (from: string, to: string) => {
  const rows = await db
    .selectDistinct({ apartmentId: NightsTable.apartmentId })
    .from(NightsTable)
    .where(matching(NightsTable, between(from, to)));
  return rows.map(({ apartmentId }) => apartmentId);
};

const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000);

const take = async (
  tx: Transaction,
  apartmentId: string,
  nights: string[],
  holderId: string,
  expiresAt: Date,
) => {
  if (!nights.length) return;
  // Expired rows are removed about once a minute. Don't wait for it.
  await remove(
    NightsTable,
    [{ apartmentId, night: nights }, lte(NightsTable.expiresAt, new Date())],
    tx,
  );
  try {
    await tx.insert(NightsTable).values(
      // In date order, so of two overlapping requests one always succeeds.
      [...nights]
        .sort()
        .map((night) => ({ apartmentId, night, holderId, expiresAt })),
    );
  } catch (err) {
    if (!isDuplicate(err)) throw err;
    throw new HttpError(409, "The apartment isn't free on these dates");
  }
};

// Takes every night or none. They stay taken until "expiresAt", so a crash
// can't block them for good. Call finishKeeping to make them permanent.
export const takeNights = (
  apartmentId: string,
  nights: string[],
  holderId: string,
  expiresAt = inMinutes(5),
) => transaction((tx) => take(tx, apartmentId, nights, holderId, expiresAt));

export const releaseNights = (holderId: string, keep: string[] = []) =>
  remove(NightsTable, [{ holderId }, notInArray(NightsTable.night, keep)]);

export const finishKeeping = (holderId: string) =>
  update(NightsTable, { holderId }, { expiresAt: null });

// Gives the nights to the booking, until finishKeeping. Nights whose time ran
// out are taken again if they are still free. If not, nothing changes.
export const keepNights = (
  apartmentId: string,
  nights: string[],
  holderId: string,
  previousHolderId = holderId,
) =>
  transaction(async (tx) => {
    const mine = {
      apartmentId,
      night: nights,
      holderId: [holderId, previousHolderId],
    };
    await update(
      NightsTable,
      [mine, isNotNull(NightsTable.expiresAt)],
      { expiresAt: inMinutes(5) },
      tx,
    );
    await update(NightsTable, mine, { holderId }, tx);
    const held = await find(NightsTable, mine, {}, tx);
    const missing = nights.filter(
      (night) => !held.some((row) => row.night === night),
    );
    await take(tx, apartmentId, missing, holderId, inMinutes(5));
  });
