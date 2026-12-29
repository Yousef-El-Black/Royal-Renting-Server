import { PipelineStage } from "mongoose";
import BookingsModel from "../models/bookings.model";
import CarBookingsModel from "../models/carBookings.model";
import { LocalText } from "./locale";

export type Transaction = {
  // Empty while a booking waits for its payment.
  _id: unknown;
  number: string | null;
  kind: "payment" | "refund" | "awaiting";
  status: "successful" | "pending" | "refund_pending" | "refunded";
  amount: number;
  method: string | null;
  at: Date;
  staffName: string | null;
  bookingType: "apartment" | "car";
  bookingId: unknown;
  bookingNumber: string;
  guestName: string;
  unitId: unknown;
  unit: LocalText;
};

const rows = (
  bookingType: Transaction["bookingType"],
  unitId: string,
  unit: string,
): Exclude<PipelineStage, PipelineStage.Merge | PipelineStage.Out>[] => [
  {
    $match: {
      $or: [
        { "payments.0": { $exists: true } },
        { "refunds.0": { $exists: true } },
        { status: "awaiting_payment" },
      ],
    },
  },
  {
    $project: {
      booking: {
        bookingType: { $literal: bookingType },
        bookingId: "$_id",
        bookingNumber: "$number",
        guestName: "$guestName",
        unitId,
        unit,
      },
      rows: {
        $concatArrays: [
          {
            $map: {
              input: { $ifNull: ["$payments", []] },
              in: {
                _id: "$$this._id",
                number: "$$this.number",
                kind: "payment",
                status: "successful",
                amount: "$$this.amount",
                method: { $ifNull: ["$$this.method", null] },
                at: "$$this.at",
                staffName: { $ifNull: ["$$this.staffName", null] },
              },
            },
          },
          {
            $map: {
              input: { $ifNull: ["$refunds", []] },
              in: {
                _id: "$$this._id",
                number: "$$this.number",
                kind: "refund",
                status: {
                  $cond: [
                    { $eq: ["$$this.status", "done"] },
                    "refunded",
                    "refund_pending",
                  ],
                },
                amount: "$$this.amount",
                method: { $ifNull: ["$paymentMethod", null] },
                at: { $ifNull: ["$$this.doneAt", "$$this.createdAt"] },
                staffName: { $ifNull: ["$$this.doneBy", null] },
              },
            },
          },
          {
            $cond: [
              { $eq: ["$status", "awaiting_payment"] },
              [
                {
                  _id: null,
                  number: null,
                  kind: "awaiting",
                  status: "pending",
                  amount: "$total",
                  method: null,
                  at: "$createdAt",
                  staffName: null,
                },
              ],
              [],
            ],
          },
        ],
      },
    },
  },
  { $unwind: "$rows" },
  { $replaceRoot: { newRoot: { $mergeObjects: ["$rows", "$booking"] } } },
];

// Every payment and refund of apartments and cars, as one list.
export const transactions = <T = Transaction>(...stages: PipelineStage[]) =>
  BookingsModel.aggregate<T>([
    ...rows("apartment", "$apartmentId", "$apartmentTitle"),
    {
      $unionWith: {
        coll: CarBookingsModel.collection.name,
        pipeline: rows("car", "$carId", "$carName"),
      },
    },
    ...stages,
  ]);

// Money that moved: what came in, less what was sent back.
export const MOVED = { status: { $in: ["successful", "refunded"] } };

export const SIGNED_AMOUNT = {
  $cond: [
    { $eq: ["$kind", "refund"] },
    { $multiply: ["$amount", -1] },
    "$amount",
  ],
};

export const totalsByStatus = async (from: Date, to: Date) => {
  const totals = await transactions<{
    _id: Transaction["status"];
    amount: number;
    count: number;
  }>(
    { $match: { at: { $gte: from, $lt: to } } },
    {
      $group: {
        _id: "$status",
        amount: { $sum: "$amount" },
        count: { $sum: 1 },
      },
    },
  );
  const find = (status: Transaction["status"]) => {
    const { amount = 0, count = 0 } =
      totals.find(({ _id }) => _id === status) ?? {};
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
