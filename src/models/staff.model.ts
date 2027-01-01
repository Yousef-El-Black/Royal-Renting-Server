import { mysqlTable, uniqueIndex, varchar } from "drizzle-orm/mysql-core";
import { exactText, moment, primaryId, timestamps } from "../db/columns";

// Never send a whole row: it has the password's hash.
const StaffTable = mysqlTable(
  "staff",
  {
    _id: primaryId(),
    name: varchar({ length: 100 }).notNull(),
    // Always in lower case.
    email: exactText({ length: 254 }).notNull(),
    // A name from config/roles.ts, or the id of a role added in the dashboard.
    role: varchar({ length: 50 }).notNull(),
    status: varchar({ length: 10, enum: ["invited", "active", "disabled"] })
      .notNull()
      .default("invited"),
    passwordHash: exactText({ length: 100 }),
    // One-time link used to accept an invitation or reset a password.
    passwordTokenHash: exactText({ length: 64 }),
    passwordTokenExpiresAt: moment(),
    lastSignInAt: moment(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("staff_email").on(table.email)],
);

export type Staff = typeof StaffTable.$inferSelect;

export default StaffTable;
