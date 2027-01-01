import { boolean, int, mysqlTable } from "drizzle-orm/mysql-core";
import { json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

const AreasTable = mysqlTable("areas", {
  _id: primaryId(),
  name: json<LocalText>().notNull(),
  // Shown after the area name, as in "Fifth Settlement, New Cairo".
  city: json<LocalText>().notNull(),
  visible: boolean().notNull().default(true),
  sortOrder: int().notNull().default(0),
  ...timestamps(),
});

export default AreasTable;
