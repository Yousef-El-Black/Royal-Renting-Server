import {
  boolean,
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

// The switches in the app's notification settings.
const ALL_ON = {
  bookingUpdates: true,
  checkInReminder: true,
  checkInGuide: true,
  email: true,
};

const GuestsTable = mysqlTable(
  "guests",
  {
    _id: primaryId(),
    // Always in lower case.
    email: exactText({ length: 254 }).notNull(),
    fullName: varchar({ length: 100 }).notNull().default(""),
    phone: varchar({ length: 30 }).notNull().default(""),
    nationality: varchar({ length: 60 }).notNull().default(""),
    // A two-letter code, such as "ar".
    language: varchar({ length: 2 }).notNull().default("en"),
    offersOptIn: boolean().notNull().default(false),
    notifications: json<typeof ALL_ON>()
      .notNull()
      .$defaultFn(() => ({ ...ALL_ON })),
    status: varchar({ length: 10, enum: ["active", "blocked"] })
      .notNull()
      .default("active"),
    // The version of the policies the guest accepted last.
    policiesVersion: int().notNull().default(0),
    policiesAcceptedAt: moment(),
    photoId: idColumn(),
    // Written by staff, never shown to the guest.
    notes: text().notNull().default(""),
    lastSeenAt: moment(),
    ...timestamps(),
  },
  (table) => [uniqueIndex("guests_email").on(table.email)],
);

export type Guest = typeof GuestsTable.$inferSelect;

export default GuestsTable;
