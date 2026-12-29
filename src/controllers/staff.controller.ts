import { Request, Response } from "express";
import { isValidObjectId } from "mongoose";
import { z } from "zod";
import { PERMISSIONS, ROLE_PERMISSIONS, STAFF_ROLES } from "../config/roles";
import RolesModel from "../models/roles.model";
import StaffModel from "../models/staff.model";
import { sendStaffInvite } from "../utils/email";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";
import { findRole } from "../utils/roles";
import { endAllSessions } from "../utils/sessions";
import {
  INVITE_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";
import { toStaffResponse } from "./auth.controller";

export const inviteBody = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().pipe(z.email()),
  role: z.string(),
});

export const updateStaffBody = z
  .object({
    name: z.string().trim().min(2).max(100),
    role: z.string(),
    status: z.enum(["active", "disabled"]),
  })
  .partial();

const checkRole = async (role: string) => {
  if (!(await findRole(role))) throw new HttpError(400, "Choose a role");
};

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
  res.json(await toStaffResponse(req.staff!));
};

// Get Team Controller
export const getStaffController = async (_req: Request, res: Response) => {
  const staff = await StaffModel.find().sort({ createdAt: 1 });
  res.json(await Promise.all(staff.map(toStaffResponse)));
};

// Get Roles Controller
export const getRolesController = async (_req: Request, res: Response) => {
  const added = await RolesModel.find().sort({ _id: 1 });
  res.json([
    ...STAFF_ROLES.map((role) => ({
      role: role as string,
      name: null,
      permissions: ROLE_PERMISSIONS[role],
    })),
    ...added.map(({ id, name, permissions }) => ({
      role: id as string,
      name,
      permissions,
    })),
  ]);
};

export const roleBody = z.object({
  name: z.string().trim().min(2).max(50),
  permissions: z
    .array(z.enum(PERMISSIONS))
    .min(1, "Choose at least one permission")
    .transform((list) => [...new Set(list)]),
});

const refuseSameName = (err: { code?: number }): never => {
  if (err.code !== 11000) throw err;
  throw new HttpError(409, "There is already a role with this name");
};

const findAddedRole = async (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  const role = id.success ? await RolesModel.findById(id.data) : null;
  if (!role) throw new HttpError(404, "Role not found");
  return role;
};

// Add Role Controller
export const createRoleController = async (req: Request, res: Response) => {
  const role = await RolesModel.create(roleBody.parse(req.body)).catch(
    refuseSameName,
  );
  const { id, name, permissions } = role;
  res.status(201).json({ role: id, name, permissions });
};

// Update Role Controller
export const updateRoleController = async (req: Request, res: Response) => {
  const input = roleBody.partial().parse(req.body);
  const role = await findAddedRole(req);
  if (
    role.id === req.staff!.role &&
    input.permissions &&
    !input.permissions.includes("settings:manage")
  ) {
    throw new HttpError(400, "You can't remove your own access to the team");
  }
  role.set(input);
  await role.save().catch(refuseSameName);
  res.json({ role: role.id, name: role.name, permissions: role.permissions });
};

// Delete Role Controller
export const deleteRoleController = async (req: Request, res: Response) => {
  const role = await findAddedRole(req);
  const members = await StaffModel.countDocuments({ role: role.id });
  if (members) {
    throw new HttpError(409, "Give its members another role first", {
      members,
    });
  }
  await role.deleteOne();
  res.json({ message: "Role deleted" });
};

// Invite Member Controller
export const inviteStaffController = async (req: Request, res: Response) => {
  const body = inviteBody.parse(req.body);
  await checkRole(body.role);
  if (await StaffModel.exists({ email: body.email })) {
    throw new HttpError(409, "This email already belongs to a member");
  }
  const staff = await StaffModel.create(body);
  const token = await createPasswordToken(staff, INVITE_TTL_SECONDS);
  await sendStaffInvite(staff.email, staff.name, token);
  res.status(201).json(await toStaffResponse(staff));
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
  const body = updateStaffBody.parse(req.body);
  if (body.role !== undefined) await checkRole(body.role);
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
  res.json(await toStaffResponse(staff));
};
