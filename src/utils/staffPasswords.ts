import { update } from "../db/queries";
import StaffTable, { Staff } from "../models/staff.model";
import { hashToken, randomToken } from "./crypto";

export const INVITE_TTL_SECONDS = 7 * 24 * 60 * 60;
export const RESET_TTL_SECONDS = 60 * 60;

export const createPasswordToken = async (staff: Staff, ttlSeconds: number) => {
  const token = randomToken();
  await update(
    StaffTable,
    { _id: staff._id },
    {
      passwordTokenHash: hashToken(token),
      passwordTokenExpiresAt: new Date(Date.now() + ttlSeconds * 1000),
    },
  );
  return token;
};
