import {
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import {
  exactText,
  idColumn,
  moment,
  primaryId,
  timestamps,
} from "../db/columns";

const SessionsTable = mysqlTable(
  "sessions",
  {
    _id: primaryId(),
    accountType: varchar({ length: 10, enum: ["guest", "staff"] }).notNull(),
    accountId: idColumn().notNull(),
    tokenHash: exactText({ length: 64 }).notNull(),
    previousTokenHash: exactText({ length: 64 }),
    ttlSeconds: int().notNull(),
    expiresAt: moment().notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("sessions_token").on(table.tokenHash),
    index("sessions_previous_token").on(table.previousTokenHash),
    index("sessions_account").on(table.accountId),
    index("sessions_expiry").on(table.expiresAt),
  ],
);

export default SessionsTable;
