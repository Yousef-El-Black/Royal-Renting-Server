import {
  index,
  int,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { createdAt, idColumn, moment, primaryId } from "../db/columns";

export const PAYMENT_METHODS = [
  "card",
  "wallet",
  "cash",
  "bank_transfer",
  "instapay",
] as const;

// Each payment and refund is one line in "Payments and refunds".
const PaymentsTable = mysqlTable(
  "payments",
  {
    _id: primaryId(),
    number: varchar({ length: 20 }).notNull(),
    bookingType: varchar({ length: 10, enum: ["apartment", "car"] }).notNull(),
    bookingId: idColumn().notNull(),
    kind: varchar({ length: 10, enum: ["payment", "refund"] }).notNull(),
    // A refund is pending until the money has really been sent.
    status: varchar({
      length: 20,
      enum: ["successful", "refund_pending", "refunded"],
    }).notNull(),
    amount: int().notNull(),
    method: varchar({ length: 20, enum: PAYMENT_METHODS }),
    // When the money moved. For a refund that wasn't sent yet, when it was made.
    at: moment().notNull(),
    // Who recorded a payment outside the app, or sent the refund.
    staffName: varchar({ length: 100 }),
    createdAt: createdAt(),
  },
  (table) => [
    uniqueIndex("payments_number").on(table.number),
    index("payments_booking").on(table.bookingId),
    index("payments_at").on(table.at),
  ],
);

export type PaymentRow = typeof PaymentsTable.$inferSelect;

export default PaymentsTable;
