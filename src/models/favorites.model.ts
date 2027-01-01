import { index, mysqlTable, uniqueIndex } from "drizzle-orm/mysql-core";
import { idColumn, primaryId, timestamps } from "../db/columns";

const FavoritesTable = mysqlTable(
  "favorites",
  {
    _id: primaryId(),
    guestId: idColumn().notNull(),
    apartmentId: idColumn().notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("favorites_guest").on(table.guestId, table.apartmentId),
    index("favorites_apartment").on(table.apartmentId),
  ],
);

export default FavoritesTable;
