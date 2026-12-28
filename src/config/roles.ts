// Matches "Team and permissions" in the app dashboard design.
export const PERMISSIONS = [
  "bookings:manage",
  "refunds:approve",
  "doorCodes:create",
  "ids:review",
  "payments:view",
  "listings:edit",
  "content:edit",
  "settings:manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const STAFF_ROLES = [
  "system_admin",
  "bookings_manager",
  "accountant",
  "content_manager",
] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  system_admin: PERMISSIONS,
  bookings_manager: ["bookings:manage", "doorCodes:create", "ids:review"],
  accountant: ["refunds:approve", "payments:view"],
  content_manager: ["listings:edit", "content:edit"],
};
