import { Types } from "mongoose";
import SchedulesModel from "../models/schedules.model";
import { HttpError } from "./httpError";

type Period = { from: Date; to: Date };

const overlapping = ({ from, to }: Period, now: Date) => ({
  from: { $lt: to },
  to: { $gt: from },
  $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
});

// Reserves a period for a holder, or moves and extends the one it has.
// Without "expiresAt" the reservation is permanent.
export const reserve = async (
  resourceId: Types.ObjectId,
  holderId: Types.ObjectId,
  { from, to }: Period,
  message: string,
  expiresAt: Date | null = null,
) => {
  const now = new Date();
  try {
    await SchedulesModel.updateOne({ _id: resourceId }, {}, { upsert: true });
  } catch (err) {
    // Someone else has just created it, which is as good.
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  const saved = await SchedulesModel.findOneAndUpdate(
    {
      _id: resourceId,
      periods: {
        $not: {
          $elemMatch: {
            holderId: { $ne: holderId },
            ...overlapping({ from, to }, now),
          },
        },
      },
    },
    [
      {
        $set: {
          periods: {
            $concatArrays: [
              {
                // Also drops periods that ended, so the list stays short.
                $filter: {
                  input: "$periods",
                  as: "period",
                  cond: {
                    $and: [
                      { $ne: ["$$period.holderId", holderId] },
                      { $gt: ["$$period.to", now] },
                      {
                        $or: [
                          { $eq: ["$$period.expiresAt", null] },
                          { $gt: ["$$period.expiresAt", now] },
                        ],
                      },
                    ],
                  },
                },
              },
              [{ holderId, from, to, expiresAt }],
            ],
          },
        },
      },
    ],
    { updatePipeline: true },
  );
  if (!saved) throw new HttpError(409, message);
};

export const release = (resourceId: Types.ObjectId, holderId: Types.ObjectId) =>
  SchedulesModel.updateOne(
    { _id: resourceId },
    { $pull: { periods: { holderId } } },
  );

// The cars or drivers that aren't free for the whole period.
export const busyIds = (period: Period, exceptHolder?: Types.ObjectId) =>
  SchedulesModel.find({
    periods: {
      $elemMatch: {
        ...(exceptHolder && { holderId: { $ne: exceptHolder } }),
        ...overlapping(period, new Date()),
      },
    },
  }).distinct("_id");

export const busyPeriods = async (resourceId: Types.ObjectId) => {
  const now = new Date();
  const schedule = await SchedulesModel.findById(resourceId);
  return (schedule?.periods ?? [])
    .filter(({ to, expiresAt }) => to > now && (!expiresAt || expiresAt > now))
    .sort((a, b) => a.from.getTime() - b.from.getTime())
    .map(({ from, to }) => ({ from, to }));
};
