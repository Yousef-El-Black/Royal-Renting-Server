import { Types } from "mongoose";
import NightsModel from "../models/nights.model";
import { HttpError } from "./httpError";

const notExpired = () => ({
  $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
});

export const takenNights = (
  apartmentIds: Types.ObjectId[],
  from: string,
  to: string,
) =>
  NightsModel.find({
    apartmentId: { $in: apartmentIds },
    night: { $gte: from, $lt: to },
    ...notExpired(),
  })
    .sort({ night: 1 })
    .lean();

export const busyApartments = (from: string, to: string) =>
  NightsModel.find({
    night: { $gte: from, $lt: to },
    ...notExpired(),
  }).distinct("apartmentId");

// Takes every night or none. They stay taken until "expiresAt", so a crash
// can't block them for good. Call keepNights to make them permanent.
export const takeNights = async (
  apartmentId: Types.ObjectId,
  nights: string[],
  holderId: Types.ObjectId,
  expiresAt = new Date(Date.now() + 5 * 60_000),
) => {
  if (!nights.length) return;
  // MongoDB removes expired documents about once a minute. Don't wait for it.
  await NightsModel.deleteMany({
    apartmentId,
    night: { $in: nights },
    expiresAt: { $lte: new Date() },
  });
  // Inserted in date order, so of two overlapping requests one always succeeds.
  const taken = [...nights].sort().map((night) => ({
    _id: new Types.ObjectId(),
    apartmentId,
    night,
    holderId,
    expiresAt,
  }));
  try {
    await NightsModel.insertMany(taken, { ordered: true });
  } catch (err) {
    await NightsModel.deleteMany({ _id: { $in: taken.map(({ _id }) => _id) } });
    if ((err as { code?: number }).code === 11000) {
      throw new HttpError(409, "The apartment isn't free on these dates");
    }
    throw err;
  }
};

export const releaseNights = (holderId: Types.ObjectId, keep: string[] = []) =>
  NightsModel.deleteMany({ holderId, night: { $nin: keep } });

export const finishKeeping = (holderId: Types.ObjectId) =>
  NightsModel.updateMany({ holderId }, { $unset: { expiresAt: 1 } });

// Makes the nights permanent and gives them to the booking. Nights whose time
// ran out are taken again if they are still free.
export const keepNights = async (
  apartmentId: Types.ObjectId,
  nights: string[],
  holderId: Types.ObjectId,
  previousHolderId = holderId,
) => {
  const mine = { apartmentId, night: { $in: nights }, holderId };
  const alreadyKept = await NightsModel.find({
    ...mine,
    expiresAt: null,
  }).distinct("night");
  await NightsModel.updateMany(
    { ...mine, holderId: { $in: [holderId, previousHolderId] } },
    { $set: { holderId }, $unset: { expiresAt: 1 } },
  );
  const held = await NightsModel.find(mine).distinct("night");
  const missing = nights.filter((night) => !held.includes(night));
  if (!missing.length) return;
  try {
    await takeNights(apartmentId, missing, holderId);
  } catch (err) {
    // Let go of the rest soon. Not at once: if the same payment is being
    // confirmed twice, the other call may be about to succeed.
    await NightsModel.updateMany(
      { ...mine, night: { $in: nights, $nin: alreadyKept } },
      { $set: { expiresAt: new Date(Date.now() + 60_000) } },
    );
    throw err;
  }
};
