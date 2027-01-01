import { asc, inArray } from "drizzle-orm";
import { Transaction } from "../db";
import { create, find } from "../db/queries";
import { Booking } from "../models/bookings.model";
import { nextNumber } from "../models/counters.model";
import PaymentsTable, { PaymentRow } from "../models/payments.model";

export type Payment = { amount: number; method?: Booking["paymentMethod"] };
type BookingType = PaymentRow["bookingType"];

// Both run inside the change of the booking, so that the money and the booking
// are always saved together.
export const addPayment = async (
  tx: Transaction,
  bookingType: BookingType,
  bookingId: string,
  { amount, method }: Payment,
  staffName?: string,
) =>
  create(
    PaymentsTable,
    {
      number: `PM-${await nextNumber("payments", tx)}`,
      bookingType,
      bookingId,
      kind: "payment",
      status: "successful",
      amount,
      method,
      at: new Date(),
      staffName,
    },
    tx,
  );

export const addRefund = async (
  tx: Transaction,
  bookingType: BookingType,
  { _id, paymentMethod }: Pick<Booking, "_id" | "paymentMethod">,
  amount: number,
) =>
  create(
    PaymentsTable,
    {
      number: `PM-${await nextNumber("payments", tx)}`,
      bookingType,
      bookingId: _id,
      kind: "refund",
      status: "refund_pending",
      amount,
      method: paymentMethod,
      at: new Date(),
    },
    tx,
  );

// The guest sees a refund without the name of who sent it.
const toRefundView = (refund: PaymentRow) => ({
  number: refund.number,
  amount: refund.amount,
  status: refund.status === "refunded" ? "done" : "pending",
  createdAt: refund.createdAt,
  doneAt: refund.status === "refunded" ? refund.at : null,
});

// The refunds of each booking, oldest first.
export const findRefunds = async (bookingIds: string[]) => {
  const rows = await find(
    PaymentsTable,
    [{ kind: "refund" }, inArray(PaymentsTable.bookingId, bookingIds)],
    { orderBy: [asc(PaymentsTable._id)] },
  );
  return (bookingId: string) =>
    rows.filter((row) => row.bookingId === bookingId).map(toRefundView);
};
