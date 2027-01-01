import { index, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { idColumn, primaryId, timestamps } from "../db/columns";

export const CAR_BLOCK_REASONS = [
  "maintenance",
  "outside_booking",
  "other",
] as const;

const CarBlocksTable = mysqlTable(
  "car_blocks",
  {
    _id: primaryId(),
    carId: idColumn().notNull(),
    // Days as "YYYY-MM-DD". The car is free again on "to".
    from: varchar({ length: 10 }).notNull(),
    to: varchar({ length: 10 }).notNull(),
    reason: varchar({ length: 30, enum: CAR_BLOCK_REASONS }).notNull(),
    note: varchar({ length: 500 }).notNull().default(""),
    createdBy: varchar({ length: 100 }),
    ...timestamps(),
  },
  (table) => [index("car_blocks_car").on(table.carId)],
);

export default CarBlocksTable;
