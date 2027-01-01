import {
  index,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, moment, primaryId } from "../db/columns";

// One row for each taken night of an apartment. The unique index is what
// makes booking the same night twice impossible, even at the same moment.
const NightsTable = mysqlTable(
  "nights",
  {
    _id: primaryId(),
    apartmentId: idColumn().notNull(),
    night: varchar({ length: 10 }).notNull(),
    // The booking, change request or block that took the night.
    holderId: idColumn().notNull(),
    // Set while waiting for payment. The night is free again after this time.
    expiresAt: moment(),
  },
  (table) => [
    uniqueIndex("nights_night").on(table.apartmentId, table.night),
    index("nights_holder").on(table.holderId),
    index("nights_expiry").on(table.expiresAt),
  ],
);

export default NightsTable;
