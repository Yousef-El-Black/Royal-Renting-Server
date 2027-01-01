import {
  boolean,
  index,
  int,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import {
  exactText,
  idColumn,
  json,
  moment,
  primaryId,
  timestamps,
} from "../db/columns";

// What a tap on the notification opens in the app.
export const OPENS = [
  "home",
  "booking",
  "guide",
  "review",
  "car_booking",
  "id",
  "search",
  "apartment",
  "cars",
] as const;

export type Opens = { screen: (typeof OPENS)[number]; id?: string };

// Everything sent to a guest. "inApp" ones are listed in the app, and an
// email is sent by the job that runs every minute.
const NotificationsTable = mysqlTable(
  "notifications",
  {
    _id: primaryId(),
    // Empty for a booking that staff added by phone, which gets emails only.
    guestId: idColumn(),
    key: varchar({ length: 50 }).notNull(),
    // The same event always has the same value, so it is never sent twice.
    eventId: exactText({ length: 150 }).notNull(),
    title: text().notNull().default(""),
    body: text().notNull().default(""),
    opens: json<Opens>()
      .notNull()
      .$defaultFn(() => ({ screen: "home" })),
    inApp: boolean().notNull(),
    readAt: moment(),
    emailStatus: varchar({
      length: 10,
      enum: ["none", "waiting", "sent", "failed"],
    })
      .notNull()
      .default("none"),
    emailTo: varchar({ length: 254 }),
    emailSubject: text(),
    emailBody: text(),
    emailAttempts: int().notNull().default(0),
    emailNextAt: moment(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("notifications_event").on(table.eventId),
    index("notifications_guest").on(table.guestId, table.inApp, table._id),
    index("notifications_email").on(table.emailStatus, table.emailNextAt),
  ],
);

export type NewNotification = typeof NotificationsTable.$inferInsert;

export default NotificationsTable;
