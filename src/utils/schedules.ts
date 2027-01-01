import { asc, gt, isNull, lt, lte, ne, or } from "drizzle-orm";
import { db } from "../db";
import {
  create,
  find,
  lockOne,
  matching,
  remove,
  transaction,
} from "../db/queries";
import CarsTable from "../models/cars.model";
import DriversTable from "../models/drivers.model";
import SchedulesTable from "../models/schedules.model";
import { HttpError } from "./httpError";

type Period = { from: Date; to: Date };

const notExpired = (now: Date) =>
  or(isNull(SchedulesTable.expiresAt), gt(SchedulesTable.expiresAt, now));

const overlapping = ({ from, to }: Period, exceptHolder?: string) => [
  lt(SchedulesTable.from, to),
  gt(SchedulesTable.to, from),
  notExpired(new Date()),
  exceptHolder ? ne(SchedulesTable.holderId, exceptHolder) : undefined,
];

// Reserves a period for a holder, or moves and extends the one it has.
// Without "expiresAt" the reservation is permanent.
export const reserve = (
  resourceId: string,
  holderId: string,
  period: Period,
  message: string,
  expiresAt: Date | null = null,
) =>
  transaction(async (tx) => {
    // Everyone who reserves the same car or driver waits here for their turn.
    const resource =
      (await lockOne(tx, CarsTable, { _id: resourceId })) ??
      (await lockOne(tx, DriversTable, { _id: resourceId }));
    if (!resource) throw new HttpError(409, message);
    const [taken] = await find(
      SchedulesTable,
      [{ resourceId }, ...overlapping(period, holderId)],
      { limit: 1 },
      tx,
    );
    if (taken) throw new HttpError(409, message);
    await remove(SchedulesTable, { resourceId, holderId }, tx);
    await create(
      SchedulesTable,
      { resourceId, holderId, from: period.from, to: period.to, expiresAt },
      tx,
    );
  });

export const release = (resourceId: string, holderId: string) =>
  remove(SchedulesTable, { resourceId, holderId });

// The cars or drivers that aren't free for the whole period.
export const busyIds = async (period: Period, exceptHolder?: string) => {
  const rows = await db
    .selectDistinct({ resourceId: SchedulesTable.resourceId })
    .from(SchedulesTable)
    .where(matching(SchedulesTable, overlapping(period, exceptHolder)));
  return rows.map(({ resourceId }) => resourceId);
};

export const busyPeriods = async (resourceId: string) => {
  const now = new Date();
  const periods = await find(
    SchedulesTable,
    [{ resourceId }, gt(SchedulesTable.to, now), notExpired(now)],
    { orderBy: [asc(SchedulesTable.from)] },
  );
  return periods.map(({ from, to }) => ({ from, to }));
};

export const removeOldPeriods = (now: Date) =>
  remove(
    SchedulesTable,
    or(lte(SchedulesTable.to, now), lte(SchedulesTable.expiresAt, now)),
  );
