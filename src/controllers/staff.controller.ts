import { Request, Response } from "express";
import { z } from "zod";
import {
  change,
  count,
  create,
  exists,
  find,
  findById,
  isDuplicate,
  remove,
} from "../db/queries";
import { PERMISSIONS, ROLE_PERMISSIONS, STAFF_ROLES } from "../config/roles";
import RolesTable from "../models/roles.model";
import StaffTable from "../models/staff.model";
import { sendStaffInvite } from "../utils/email";
import { HttpError } from "../utils/httpError";
import { isId, objectId } from "../utils/objectId";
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
  const staff = isId(id) ? await findById(StaffTable, id) : null;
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
  const staff = await find(
    StaffTable,
    {},
    { orderBy: [StaffTable.createdAt, StaffTable._id] },
  );
  res.json(await Promise.all(staff.map(toStaffResponse)));
};

// Get Roles Controller
export const getRolesController = async (_req: Request, res: Response) => {
  const added = await find(RolesTable, {}, { orderBy: [RolesTable._id] });
  res.json([
    ...STAFF_ROLES.map((role) => ({
      role: role as string,
      name: null,
      permissions: ROLE_PERMISSIONS[role],
    })),
    ...added.map(({ _id, name, permissions }) => ({
      role: _id,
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

const refuseSameName = (err: unknown): never => {
  if (!isDuplicate(err)) throw err;
  throw new HttpError(409, "There is already a role with this name");
};

const findAddedRole = async (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  const role = id.success ? await findById(RolesTable, id.data) : null;
  if (!role) throw new HttpError(404, "Role not found");
  return role;
};

// Add Role Controller
export const createRoleController = async (req: Request, res: Response) => {
  const role = await create(RolesTable, roleBody.parse(req.body)).catch(
    refuseSameName,
  );
  const { _id, name, permissions } = role;
  res.status(201).json({ role: _id, name, permissions });
};

// Update Role Controller
export const updateRoleController = async (req: Request, res: Response) => {
  const input = roleBody.partial().parse(req.body);
  const role = await findAddedRole(req);
  if (
    role._id === req.staff!.role &&
    input.permissions &&
    !input.permissions.includes("settings:manage")
  ) {
    throw new HttpError(400, "You can't remove your own access to the team");
  }
  const saved = await change(RolesTable, { _id: role._id }, input).catch(
    refuseSameName,
  );
  const { _id, name, permissions } = saved!;
  res.json({ role: _id, name, permissions });
};

// Delete Role Controller
export const deleteRoleController = async (req: Request, res: Response) => {
  const role = await findAddedRole(req);
  const members = await count(StaffTable, { role: role._id });
  if (members) {
    throw new HttpError(409, "Give its members another role first", {
      members,
    });
  }
  await remove(RolesTable, { _id: role._id });
  res.json({ message: "Role deleted" });
};

// Invite Member Controller
export const inviteStaffController = async (req: Request, res: Response) => {
  const body = inviteBody.parse(req.body);
  await checkRole(body.role);
  if (await exists(StaffTable, { email: body.email })) {
    throw new HttpError(409, "This email already belongs to a member");
  }
  const staff = await create(StaffTable, body);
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
  if (staff._id === req.staff!._id && (body.role || body.status)) {
    throw new HttpError(400, "You can't change your own role or status");
  }
  if (body.status === "active" && !staff.passwordHash) {
    throw new HttpError(409, "This member hasn't accepted the invitation yet");
  }
  const saved = await change(StaffTable, { _id: staff._id }, body);
  if (body.status === "disabled") await endAllSessions(staff._id);
  res.json(await toStaffResponse(saved!));
};
