import { int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, moment } from "../db/columns";

// One row for each section in config/content.ts that was ever changed.
const ContentTable = mysqlTable("content", {
  _id: varchar("id", { length: 50 }).primaryKey(),
  // Waiting to be published. Empty when the app shows the latest version.
  draft: json<unknown>(),
  draftBy: varchar({ length: 100 }),
  draftAt: moment(),
  published: json<unknown>(),
  publishedBy: varchar({ length: 100 }),
  publishedAt: moment(),
  // Only for the policies: goes up when guests must accept them again.
  version: int().notNull().default(1),
});

export default ContentTable;
