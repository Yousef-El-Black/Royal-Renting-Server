import { Request, RequestHandler } from "express";
import { Permission } from "../config/roles";
import GuestsModel, { Guest } from "../models/guests.model";
import SessionsModel from "../models/sessions.model";
import StaffModel, { Staff } from "../models/staff.model";
import { HttpError } from "../utils/httpError";
import { findRole } from "../utils/roles";
import { AccountType, readToken } from "../utils/sessions";

declare global {
  namespace Express {
    interface Request {
      guest?: Guest;
      staff?: Staff;
      permissions?: readonly Permission[];
    }
  }
}

// The account is read on every request, so blocking someone takes effect at once.
const readAccountId = async (req: Request, type: AccountType) => {
  const [scheme, token] = (req.get("Authorization") || "").split(" ");
  if (scheme !== "Bearer" || !token) {
    throw new HttpError(401, "Please sign in");
  }
  const payload = readToken(token, "access");
  if (payload.type !== type) {
    throw new HttpError(403, "You don't have access to this");
  }
  const session = await SessionsModel.exists({
    _id: payload.sid,
    accountId: payload.sub,
    expiresAt: { $gt: new Date() },
  });
  if (!session) throw new HttpError(401, "Please sign in again");
  return payload.sub;
};

export const requireGuest: RequestHandler = async (req, _res, next) => {
  const guest = await GuestsModel.findById(await readAccountId(req, "guest"));
  if (!guest) throw new HttpError(401, "Please sign in again");
  if (guest.status === "blocked") {
    throw new HttpError(403, "This account is blocked");
  }
  // "Last seen" in the dashboard. Saved every few minutes, not on every request.
  if (!guest.lastSeenAt || Date.now() - guest.lastSeenAt.getTime() > 300_000) {
    guest.lastSeenAt = new Date();
    await GuestsModel.updateOne(
      { _id: guest._id },
      { lastSeenAt: guest.lastSeenAt },
    );
  }
  req.guest = guest;
  next();
};

export const can = (req: Request, permission: Permission) =>
  Boolean(req.permissions?.includes(permission));

// With several permissions, having one of them is enough.
export const requireStaff =
  (...anyOf: Permission[]): RequestHandler =>
  async (req, _res, next) => {
    const staff = await StaffModel.findById(await readAccountId(req, "staff"));
    if (!staff || staff.status !== "active") {
      throw new HttpError(401, "Please sign in again");
    }
    // Read on every request too, so a change to a role takes effect at once.
    req.staff = staff;
    req.permissions = (await findRole(staff.role))?.permissions ?? [];
    if (anyOf.length && !anyOf.some((permission) => can(req, permission))) {
      throw new HttpError(403, "You don't have access to this");
    }
    next();
  };
