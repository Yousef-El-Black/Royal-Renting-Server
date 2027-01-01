import { Request, Response } from "express";
import { SQL, and, desc, eq, lt, or } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { change, contains, find, findOne, pageOf, within } from "../db/queries";
import BookingsTable, { Activity, activity } from "../models/bookings.model";
import CarBookingsTable, { CANCEL_PENDING } from "../models/carBookings.model";
import ChangeRequestsTable from "../models/changeRequests.model";
import PaymentsTable from "../models/payments.model";
import { expireUnpaid } from "../utils/bookings";
import { expireUnpaidCars } from "../utils/carBookings";
import { HttpError } from "../utils/httpError";
import { pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";
import { between, periodQuery, readPeriod } from "../utils/periods";
import {
  COUNT,
  TOTAL,
  TRANSACTIONS,
  Transaction,
  findTransactions,
  totalsByStatus,
} from "../utils/transactions";

const PAGE_SIZE = 10;

// Refunds that guests asked for and nobody approved yet.
const awaitingApproval = async () => {
  const [stays, cars] = await Promise.all([
    find(ChangeRequestsTable, [
      { status: "pending", type: "cancel" },
      lt(ChangeRequestsTable.difference, 0),
    ]),
    find(CarBookingsTable, [{ status: "confirmed" }, CANCEL_PENDING]),
  ]);
  const amounts = [
    ...stays.map(({ difference }) => -difference),
    ...cars.map((car) => car.amountPaid - (car.cancelRequest?.fee ?? 0)),
  ].filter((amount) => amount > 0);
  return {
    amount: amounts.reduce((sum, amount) => sum + amount, 0),
    count: amounts.length,
  };
};

const toSend = async () => {
  const [{ amount, count }] = await db
    .select({ amount: TOTAL, count: COUNT })
    .from(TRANSACTIONS)
    .where(eq(TRANSACTIONS.status, "refund_pending"));
  return { amount: amount ?? 0, count };
};

export const getPaymentsQuery = periodQuery.extend({
  tab: z.enum(["all", "successful", "pending", "refunds"]).default("all"),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

// Get Payments Controller
export const getPaymentsController = async (req: Request, res: Response) => {
  const { tab, q, page, ...query } = getPaymentsQuery.parse(req.query);
  await Promise.all([expireUnpaid(), expireUnpaidCars()]);
  const { current } = readPeriod(query);
  const at = between(current);
  const kinds: Record<typeof tab, SQL | undefined> = {
    all: undefined,
    successful: eq(TRANSACTIONS.kind, "payment"),
    pending: eq(TRANSACTIONS.kind, "awaiting"),
    refunds: eq(TRANSACTIONS.kind, "refund"),
  };
  const filter = and(
    kinds[tab],
    // A refund that still has to be sent stays in the list, however old it is.
    or(within(TRANSACTIONS.at, at), eq(TRANSACTIONS.status, "refund_pending")),
    q
      ? or(
          contains(TRANSACTIONS.number, q),
          contains(TRANSACTIONS.bookingNumber, q),
          contains(TRANSACTIONS.guestName, q),
        )
      : undefined,
  );
  const [totals, awaiting, refundsToSend, [{ total }], rows] =
    await Promise.all([
      totalsByStatus(at),
      awaitingApproval(),
      toSend(),
      db.select({ total: COUNT }).from(TRANSACTIONS).where(filter),
      findTransactions(filter, {
        orderBy: [
          desc(TRANSACTIONS.at),
          desc(TRANSACTIONS.number),
          desc(TRANSACTIONS.bookingNumber),
        ],
        ...pageOf(page, PAGE_SIZE),
      }),
    ]);
  const language = requestLanguage(req);
  res.json({
    period: current,
    stats: { ...totals, awaitingApproval: awaiting, refundsToSend },
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    transactions: rows.map(
      ({ unitId: _unitId, unit, ...row }: Transaction) => ({
        ...row,
        unit: pickText(unit, language),
      }),
    ),
  });
};

// Mark Refund as Sent Controller (for refunds sent outside Paymob)
export const markRefundedController = async (req: Request, res: Response) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Refund not found");
  const refund = await findOne(PaymentsTable, { _id: id.data, kind: "refund" });
  if (!refund) throw new HttpError(404, "Refund not found");
  const staffName = req.staff!.name;
  const done = await change(
    PaymentsTable,
    { _id: refund._id, status: "refund_pending" },
    { status: "refunded", at: new Date(), staffName },
  );
  if (!done) throw new HttpError(409, "This refund was already sent");
  const log = ({ activity: old }: { activity: Activity[] }) => ({
    activity: [...old, activity("refund_sent", staffName)],
  });
  if (refund.bookingType === "car") {
    await change(CarBookingsTable, { _id: refund.bookingId }, log);
  } else {
    await change(BookingsTable, { _id: refund.bookingId }, log);
  }
  res.json({ message: "Refund marked as sent" });
};
