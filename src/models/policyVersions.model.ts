import { int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, moment, primaryId } from "../db/columns";

// Every published text of the policies, so it's always possible to see what a
// guest had accepted when they booked.
const PolicyVersionsTable = mysqlTable("policy_versions", {
  _id: primaryId(),
  version: int().notNull(),
  policies: json<unknown>().notNull(),
  publishedAt: moment().notNull(),
  publishedBy: varchar({ length: 100 }),
});

export default PolicyVersionsTable;
