import {
  boolean,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { exactText, primaryId } from "../db/columns";

export const PLATFORMS = ["ios", "android"] as const;

// One row for each phone and day. "deviceId" is a random value that the app
// makes, so it says nothing about who the guest is.
const AppVisitsTable = mysqlTable(
  "app_visits",
  {
    _id: primaryId(),
    deviceId: exactText({ length: 64 }).notNull(),
    day: varchar({ length: 10 }).notNull(),
    platform: varchar({ length: 10, enum: PLATFORMS }).notNull(),
    // Opened the page of an apartment or a car.
    viewed: boolean().notNull().default(false),
  },
  (table) => [uniqueIndex("app_visits_day").on(table.day, table.deviceId)],
);

export default AppVisitsTable;
