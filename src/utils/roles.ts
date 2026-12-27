import { isValidObjectId } from "mongoose";
import {
  Permission,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
  StaffRole,
} from "../config/roles";
import RolesModel from "../models/roles.model";

const isBuiltIn = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

// "role" is one of the original names, or the id of a role added later.
export const findRole = async (role: string) => {
  if (isBuiltIn(role)) {
    return { name: null, permissions: ROLE_PERMISSIONS[role] };
  }
  const added = isValidObjectId(role) ? await RolesModel.findById(role) : null;
  return added
    ? { name: added.name, permissions: added.permissions as Permission[] }
    : null;
};
