import { index, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { idColumn, primaryId, timestamps } from "../db/columns";

export const BLOCK_REASONS = [
  "maintenance",
  "website_booking",
  "owner_stay",
  "other",
] as const;

const BlocksTable = mysqlTable(
  "blocks",
  {
    _id: primaryId(),
    apartmentId: idColumn().notNull(),
    from: varchar({ length: 10 }).notNull(),
    // The day the apartment is free again, like a check-out date.
    to: varchar({ length: 10 }).notNull(),
    reason: varchar({ length: 30, enum: BLOCK_REASONS }).notNull(),
    note: varchar({ length: 500 }).notNull().default(""),
    createdBy: varchar({ length: 100 }),
    ...timestamps(),
  },
  (table) => [index("blocks_apartment").on(table.apartmentId)],
);

export default BlocksTable;
