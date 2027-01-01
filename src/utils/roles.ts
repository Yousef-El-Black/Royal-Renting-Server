import {
  Permission,
  ROLE_PERMISSIONS,
  STAFF_ROLES,
  StaffRole,
} from "../config/roles";
import { findById } from "../db/queries";
import RolesTable from "../models/roles.model";

const isBuiltIn = (role: string): role is StaffRole =>
  (STAFF_ROLES as readonly string[]).includes(role);

// "role" is one of the original names, or the id of a role added later.
export const findRole = async (
  role: string,
): Promise<{
  name: string | null;
  permissions: readonly Permission[];
} | null> => {
  if (isBuiltIn(role)) {
    return { name: null, permissions: ROLE_PERMISSIONS[role] };
  }
  const added = await findById(RolesTable, role);
  return added ? { name: added.name, permissions: added.permissions } : null;
};
