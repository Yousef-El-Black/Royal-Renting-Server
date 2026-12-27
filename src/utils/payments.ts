import { Booking } from "../models/bookings.model";
import { nextNumber } from "../models/counters.model";

export type Payment = { amount: number; method?: Booking["paymentMethod"] };

const paymentNumber = async () => `PM-${await nextNumber("payments")}`;

export const newPayment = async (payment: Payment, staffName?: string) => ({
  number: await paymentNumber(),
  amount: payment.amount,
  method: payment.method,
  at: new Date(),
  staffName,
});

export const newRefund = async (amount: number) => ({
  number: await paymentNumber(),
  amount,
  status: "pending" as const,
});

// The guest sees a refund without the name of who sent it.
export const toRefundView = ({
  number,
  amount,
  status,
  createdAt,
  doneAt,
}: Booking["refunds"][number]) => ({
  number,
  amount,
  status,
  createdAt,
  doneAt: doneAt ?? null,
});
