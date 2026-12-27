import { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { ROLE_PERMISSIONS, STAFF_ROLES } from "../config/roles";
import StaffModel from "../models/staff.model";
import { sendStaffInvite } from "../utils/email";
import { HttpError } from "../utils/httpError";
import { endAllSessions } from "../utils/sessions";
import {
  INVITE_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";
import { toStaffResponse } from "./auth.controller";

const inviteBody = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.enum(STAFF_ROLES),
});

const updateBody = z
  .object({
    name: z.string().trim().min(2).max(100),
    role: z.enum(STAFF_ROLES),
    status: z.enum(["active", "disabled"]),
  })
  .partial();

const findStaff = async (id: unknown) => {
  const staff = isValidObjectId(id)
    ? await StaffModel.findById(id).select("+passwordHash")
    : null;
  if (!staff) throw new HttpError(404, "Member not found");
  return staff;
};

// Get My Staff Account Controller
export const getMyStaffAccountController = async (
  req: Request,
  res: Response,
) => {
  res.json(toStaffResponse(req.staff!));
};

// Get Team Controller
export const getStaffController = async (_req: Request, res: Response) => {
  const staff = await StaffModel.find().sort({ createdAt: 1 });
  res.json(staff.map(toStaffResponse));
};

// Get Roles Controller
export const getRolesController = async (_req: Request, res: Response) => {
  res.json(
    STAFF_ROLES.map((role) => ({ role, permissions: ROLE_PERMISSIONS[role] })),
  );
};

// Invite Member Controller
export const inviteStaffController = async (req: Request, res: Response) => {
  const body = inviteBody.parse(req.body);
  if (await StaffModel.exists({ email: body.email })) {
    throw new HttpError(409, "This email already belongs to a member");
  }
  const staff = await StaffModel.create(body);
  const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
  await sendStaffInvite(staff.email, staff.name, token);
  res.status(201).json(toStaffResponse(staff));
};

// Resend Invitation Controller
export const resendInviteController = async (req: Request, res: Response) => {
  const staff = await findStaff(req.params.id);
  if (staff.status !== "invited") {
    throw new HttpError(409, "This member has already joined");
  }
  const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
  await sendStaffInvite(staff.email, staff.name, token);
  res.json({ message: "Invitation sent" });
};

// Update Member Controller
export const updateStaffController = async (req: Request, res: Response) => {
  const body = updateBody.parse(req.body);
  const staff = await findStaff(req.params.id);
  // Keeps at least one admin: nobody can remove their own access by mistake.
  if (staff.id === req.staff!.id && (body.role || body.status)) {
    throw new HttpError(400, "You can't change your own role or status");
  }
  if (body.status === "active" && !staff.passwordHash) {
    throw new HttpError(409, "This member hasn't accepted the invitation yet");
  }
  staff.set(body);
  await staff.save();
  if (body.status === "disabled") await endAllSessions(staff._id);
  res.json(toStaffResponse(staff));
};
