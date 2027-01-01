import { mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, moment, primaryId } from "../db/columns";

// The "Change log" of "Times and rules".
const RuleChangesTable = mysqlTable("rule_changes", {
  _id: primaryId(),
  at: moment().notNull(),
  staffName: varchar({ length: 100 }).notNull(),
  changes: json<{ rule: string; from: unknown; to: unknown }[]>().notNull(),
});

export default RuleChangesTable;
