import { mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { primaryId, timestamps } from "../db/columns";

// Why guests leave. It never says who.
const AccountDeletionsTable = mysqlTable("account_deletions", {
  _id: primaryId(),
  reason: varchar({ length: 50 }).notNull(),
  ...timestamps(),
});

export default AccountDeletionsTable;
