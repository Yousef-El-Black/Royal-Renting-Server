import { boolean, int, mysqlTable } from "drizzle-orm/mysql-core";
import { json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

// Sedan, SUV and so on. The app shows them as filters.
const CarTypesTable = mysqlTable("car_types", {
  _id: primaryId(),
  name: json<LocalText>().notNull(),
  visible: boolean().notNull().default(true),
  sortOrder: int().notNull().default(0),
  ...timestamps(),
});

export default CarTypesTable;
