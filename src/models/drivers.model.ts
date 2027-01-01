import { boolean, double, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { primaryId, timestamps } from "../db/columns";

const DriversTable = mysqlTable("drivers", {
  _id: primaryId(),
  name: varchar({ length: 100 }).notNull(),
  phone: varchar({ length: 30 }).notNull(),
  // Last valid day, as "YYYY-MM-DD".
  licenceValidUntil: varchar({ length: 10 }).notNull(),
  rating: double(),
  active: boolean().notNull().default(true),
  ...timestamps(),
});

export type Driver = typeof DriversTable.$inferSelect;

export default DriversTable;
