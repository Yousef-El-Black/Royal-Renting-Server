import {
  boolean,
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, json, moment, primaryId, timestamps } from "../db/columns";
import { PricedNight } from "./bookings.model";

const ChangeRequestsTable = mysqlTable(
  "change_requests",
  {
    _id: primaryId(),
    bookingId: idColumn().notNull(),
    type: varchar({
      length: 10,
      enum: ["extend", "dates", "cancel"],
    }).notNull(),
    status: varchar({
      length: 20,
      // "awaiting_payment" is approved, until the guest pays the difference.
      enum: ["pending", "awaiting_payment", "applied", "declined", "expired"],
    })
      .notNull()
      .default("pending"),
    // True while the request is open and empty after it, never false. The
    // unique index below ignores empty ones, so a booking has one at a time.
    open: boolean(),

    checkIn: varchar({ length: 10 }),
    checkOut: varchar({ length: 10 }),
    nights: json<PricedNight[]>()
      .notNull()
      .$defaultFn(() => []),
    // What the guest pays, or gets back when negative.
    difference: int().notNull().default(0),

    reason: varchar({ length: 500 }),
    declineReason: varchar({ length: 500 }),
    decidedBy: varchar({ length: 100 }),
    decidedAt: moment(),
    holdExpiresAt: moment(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("change_requests_open").on(table.bookingId, table.open),
    index("change_requests_status").on(table.status),
  ],
);

export type ChangeRequest = typeof ChangeRequestsTable.$inferSelect;

export default ChangeRequestsTable;
