import { SQL, SQLWrapper, and, eq, inArray, sql } from "drizzle-orm";
import { unionAll } from "drizzle-orm/mysql-core";
import { db } from "../db";
import { within } from "../db/queries";
import BookingsTable from "../models/bookings.model";
import CarBookingsTable from "../models/carBookings.model";
import PaymentsTable from "../models/payments.model";
import { LocalText } from "./locale";

type Bookings = typeof BookingsTable | typeof CarBookingsTable;

const SOURCES = [
  {
    type: "apartment",
    table: BookingsTable,
    unitId: BookingsTable.apartmentId,
    unit: BookingsTable.apartmentTitle,
  },
  {
    type: "car",
    table: CarBookingsTable,
    unitId: CarBookingsTable.carId,
    unit: CarBookingsTable.carName,
  },
] as const;

const empty = sql`null`;

// The columns that payments and bookings waiting for one have in common.
const columns = (
  { type, table, unitId, unit }: (typeof SOURCES)[number],
  own: Record<
    "_id" | "number" | "kind" | "status" | "amount" | "method" | "at" | "staff",
    SQLWrapper
  >,
) => ({
  // Empty while a booking waits for its payment.
  _id: sql<string | null>`${own._id}`.as("_id"),
  number: sql<string | null>`${own.number}`.as("number"),
  kind: sql<"payment" | "refund" | "awaiting">`${own.kind}`.as("kind"),
  status: sql<
    "successful" | "pending" | "refund_pending" | "refunded"
  >`${own.status}`.as("status"),
  amount: sql<number>`${own.amount}`.as("amount"),
  method: sql<string | null>`${own.method}`.as("method"),
  at: sql<Date>`${own.at}`.mapWith(PaymentsTable.at).as("at"),
  staffName: sql<string | null>`${own.staff}`.as("staffName"),
  bookingType: sql<"apartment" | "car">`${type}`.as("bookingType"),
  bookingId: sql<string>`${table._id}`.as("bookingId"),
  bookingNumber: sql<string>`${table.number}`.as("bookingNumber"),
  guestName: sql<string>`${table.guestName}`.as("guestName"),
  unitId: sql<string>`${unitId}`.as("unitId"),
  unit: sql<LocalText | null>`${unit}`
    .mapWith(BookingsTable.apartmentTitle)
    .as("unit"),
});

const paid = (source: (typeof SOURCES)[number]) =>
  db
    .select(
      columns(source, { ...PaymentsTable, staff: PaymentsTable.staffName }),
    )
    .from(PaymentsTable)
    .innerJoin(source.table, eq(source.table._id, PaymentsTable.bookingId));

const awaiting = (source: (typeof SOURCES)[number]) =>
  db
    .select(
      columns(source, {
        _id: empty,
        number: empty,
        kind: sql`'awaiting'`,
        status: sql`'pending'`,
        amount: source.table.total,
        method: empty,
        at: source.table.createdAt,
        staff: empty,
      }),
    )
    .from(source.table)
    .where(eq(source.table.status, "awaiting_payment"));

// Every payment and refund of apartments and cars, as one list.
export const TRANSACTIONS = unionAll(
  paid(SOURCES[0]),
  paid(SOURCES[1]),
  awaiting(SOURCES[0]),
  awaiting(SOURCES[1]),
).as("transactions");

export const findTransactions = (
  where: SQL | undefined,
  {
    orderBy = [],
    limit = Number.MAX_SAFE_INTEGER,
    offset = 0,
  }: { orderBy?: SQL[]; limit?: number; offset?: number } = {},
) =>
  db
    .select()
    .from(TRANSACTIONS)
    .where(where)
    .orderBy(...orderBy)
    .limit(limit)
    .offset(offset);

export type Transaction = Awaited<ReturnType<typeof findTransactions>>[number];

// Money that moved: what came in, less what was sent back.
export const MOVED = inArray(TRANSACTIONS.status, ["successful", "refunded"]);

export const SIGNED_TOTAL =
  sql`sum(if(${TRANSACTIONS.kind} = 'refund', -${TRANSACTIONS.amount}, ${TRANSACTIONS.amount}))`.mapWith(
    Number,
  );

export const TOTAL = sql`sum(${TRANSACTIONS.amount})`.mapWith(Number);
export const COUNT = sql`count(*)`.mapWith(Number);

// When the first payment of a booking arrived. Empty without payments.
export const firstPaidAt = (bookings: Bookings) =>
  sql`(select min(${PaymentsTable.at}) from ${PaymentsTable} where ${and(
    eq(PaymentsTable.bookingId, bookings._id),
    eq(PaymentsTable.kind, "payment"),
  )})`;

export const totalsByStatus = async (period: { from: Date; to: Date }) => {
  const totals = await db
    .select({ status: TRANSACTIONS.status, amount: TOTAL, count: COUNT })
    .from(TRANSACTIONS)
    .where(within(TRANSACTIONS.at, period))
    .groupBy(TRANSACTIONS.status);
  const find = (wanted: Transaction["status"]) => {
    const { amount = 0, count = 0 } =
      totals.find(({ status }) => status === wanted) ?? {};
    return { amount, count };
  };
  const collected = find("successful");
  const refunded = find("refunded");
  return {
    collected,
    refunded,
    netRevenue: collected.amount - refunded.amount,
  };
};
