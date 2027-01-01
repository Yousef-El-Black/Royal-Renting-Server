import { index, mysqlTable, uniqueIndex } from "drizzle-orm/mysql-core";
import { idColumn, moment, primaryId } from "../db/columns";

// The reserved periods of the cars and drivers. utils/schedules.ts adds them
// one at a time for each car or driver, so two can't overlap.
const SchedulesTable = mysqlTable(
  "schedules",
  {
    _id: primaryId(),
    // The car or the driver.
    resourceId: idColumn().notNull(),
    // The car booking or block that reserved the period.
    holderId: idColumn().notNull(),
    from: moment().notNull(),
    to: moment().notNull(),
    // Set while waiting for payment. The period is free after this time.
    expiresAt: moment(),
  },
  (table) => [
    uniqueIndex("schedules_holder").on(table.resourceId, table.holderId),
    index("schedules_period").on(table.resourceId, table.to),
  ],
);

export default SchedulesTable;
