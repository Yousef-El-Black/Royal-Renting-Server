import { getTableColumns } from "drizzle-orm";
import { boolean, int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, timestamps } from "../db/columns";
import { findById } from "../db/queries";

export const ON_REQUEST = ["on_request", "not_available"] as const;

// "Times and rules" in the app dashboard. One row holds them all.
const BookingRulesTable = mysqlTable("booking_rules", {
  _id: varchar("id", { length: 10 }).primaryKey().default("rules"),
  checkInTime: varchar({ length: 5 }).notNull().default("14:00"),
  checkOutTime: varchar({ length: 5 }).notNull().default("12:00"),
  // What the app tells guests. Staff arrange it with them.
  earlyCheckIn: varchar({ length: 20, enum: ON_REQUEST })
    .notNull()
    .default("on_request"),
  lateCheckOut: varchar({ length: 20, enum: ON_REQUEST })
    .notNull()
    .default("on_request"),
  guideHoursBefore: int().notNull().default(24),
  minStay: int().notNull().default(1),
  maxStay: int().notNull().default(90),
  maxDaysAhead: int().notNull().default(365),
  paymentMinutes: int().notNull().default(30),
  serviceFee: int().notNull().default(0),
  freeCancelHours: int().notNull().default(48),
  lateCancelNights: int().notNull().default(1),
  // When off, cancelling a paid booking waits for approval.
  autoRefund: boolean().notNull().default(false),
  // Working days that guests are told a refund takes.
  refundDaysFrom: int().notNull().default(5),
  refundDaysTo: int().notNull().default(10),
  changeHours: int().notNull().default(48),
  // Time on the check-out day until which a stay can be extended.
  extendUntilTime: varchar({ length: 5 }).notNull().default("10:00"),
  autoApproveExtensions: boolean().notNull().default(false),

  // Opens the check-in guide only after the guest's ID is accepted.
  requireId: boolean().notNull().default(true),
  // How long guests are told the review of their ID takes.
  idReviewHours: int().notNull().default(1),
  // The same time twice means all day.
  supportFrom: varchar({ length: 5 }).notNull().default("00:00"),
  supportTo: varchar({ length: 5 }).notNull().default("00:00"),
  // Publishes reviews of 4 stars and up without waiting for staff.
  autoPublishReviews: boolean().notNull().default(false),

  // Hours before arrival. An empty list turns the reminder off.
  arrivalReminderHours: json<number[]>()
    .notNull()
    .$defaultFn(() => [24, 3]),
  checkoutReminderTime: varchar({ length: 5 }).notNull().default("09:00"),
  reviewRequestDays: int().notNull().default(1),

  carMinDays: int().notNull().default(1),
  carHoursFrom: varchar({ length: 5 }).notNull().default("08:00"),
  // "00:00" means midnight.
  carHoursTo: varchar({ length: 5 }).notNull().default("00:00"),
  airportFee: int().notNull().default(600),
  driverDetailsHours: int().notNull().default(2),
  carFreeCancelHours: int().notNull().default(24),
  carLateCancelDays: int().notNull().default(1),
  ...timestamps(),
});

export type BookingRules = typeof BookingRulesTable.$inferSelect;

// The rules before anyone changes them.
const originalRules = () =>
  Object.fromEntries(
    Object.entries(getTableColumns(BookingRulesTable)).map(([name, column]) => [
      name,
      column.defaultFn ? column.defaultFn() : column.default,
    ]),
  ) as BookingRules;

export const getRules = async () =>
  (await findById(BookingRulesTable, "rules")) ?? originalRules();

export default BookingRulesTable;
