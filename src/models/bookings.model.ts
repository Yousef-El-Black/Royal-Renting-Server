import {
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, json, moment, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";
import { PAYMENT_METHODS } from "./payments.model";

export const BOOKING_STATUSES = [
  "awaiting_payment",
  "confirmed",
  "cancelled",
  "expired",
] as const;

export type Activity = { type: string; at: string; staffName?: string };
export const activity = (type: string, staffName?: string): Activity => ({
  type,
  at: new Date().toISOString(),
  staffName,
});

export type PricedNight = { date: string; price: number };

// What bookings of apartments and cars have in common. Their payments and
// refunds are in payments.model.ts.
export const bookingFields = () => ({
  _id: primaryId(),
  number: varchar({ length: 20 }).notNull(),
  source: varchar({ length: 10, enum: ["app", "staff"] }).notNull(),
  // Empty for bookings that staff enter from a phone call or WhatsApp.
  guestId: idColumn(),
  guestName: varchar({ length: 100 }).notNull(),
  guestPhone: varchar({ length: 30 }).notNull().default(""),
  guestEmail: varchar({ length: 254 }).notNull().default(""),

  total: int().notNull(),
  amountPaid: int().notNull().default(0),
  paymentMethod: varchar({ length: 20, enum: PAYMENT_METHODS }),
  status: varchar({ length: 20, enum: BOOKING_STATUSES })
    .notNull()
    .default("awaiting_payment"),
  holdExpiresAt: moment(),
  cancelledAt: moment(),
  cancelReason: varchar({ length: 500 }),
  cancellationFee: int(),
  activity: json<Activity[]>()
    .notNull()
    .$defaultFn(() => []),
  ...timestamps(),
});

const BookingsTable = mysqlTable(
  "bookings",
  {
    ...bookingFields(),
    apartmentId: idColumn().notNull(),
    // Copied, so an old booking still reads well if the apartment changes.
    apartmentTitle: json<LocalText>(),

    checkIn: varchar({ length: 10 }).notNull(),
    checkOut: varchar({ length: 10 }).notNull(),
    checkInTime: varchar({ length: 5 }).notNull(),
    checkOutTime: varchar({ length: 5 }).notNull(),
    adults: int().notNull(),
    children: int().notNull().default(0),

    nights: json<PricedNight[]>()
      .notNull()
      .$defaultFn(() => []),
    serviceFee: int().notNull(),

    doorCode: varchar({ length: 8 }),
    // Set when staff send the guide before its normal time.
    guideSentAt: moment(),
    guideOpenedAt: moment(),
    appliedChangeIds: json<string[]>()
      .notNull()
      .$defaultFn(() => []),
  },
  (table) => [
    uniqueIndex("bookings_number").on(table.number),
    index("bookings_guest").on(table.guestId),
    index("bookings_apartment").on(table.apartmentId),
    index("bookings_status").on(table.status, table.checkIn),
  ],
);

export type Booking = typeof BookingsTable.$inferSelect;

export default BookingsTable;
