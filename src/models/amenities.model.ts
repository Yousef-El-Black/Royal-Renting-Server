import { boolean, int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

const AmenitiesTable = mysqlTable("amenities", {
  _id: primaryId(),
  name: json<LocalText>().notNull(),
  icon: varchar({ length: 100 }).notNull().default(""),
  visible: boolean().notNull().default(true),
  sortOrder: int().notNull().default(0),
  ...timestamps(),
});

export default AmenitiesTable;
