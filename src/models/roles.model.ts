import { mysqlTable, uniqueIndex } from "drizzle-orm/mysql-core";
import { Permission } from "../config/roles";
import { exactText, json, primaryId, timestamps } from "../db/columns";

// Roles added in the dashboard, next to the four in config/roles.ts.
const RolesTable = mysqlTable(
  "roles",
  {
    _id: primaryId(),
    name: exactText({ length: 100 }).notNull(),
    permissions: json<Permission[]>()
      .notNull()
      .$defaultFn(() => []),
    ...timestamps(),
  },
  (table) => [uniqueIndex("roles_name").on(table.name)],
);

export default RolesTable;
