import { Request, Response } from "express";
import { PipelineStage } from "mongoose";
import { z } from "zod";
import BookingsModel from "../models/bookings.model";
import CarBookingsModel from "../models/carBookings.model";
import ChangeRequestsModel from "../models/changeRequests.model";
import { expireUnpaid } from "../utils/bookings";
import { expireUnpaidCars } from "../utils/carBookings";
import { HttpError } from "../utils/httpError";
import { pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";
import { between, periodQuery, readPeriod } from "../utils/periods";
import {
  Transaction,
  totalsByStatus,
  transactions,
} from "../utils/transactions";

const PAGE_SIZE = 10;
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Refunds that guests asked for and nobody approved yet.
const awaitingApproval = async () => {
  const [stays, cars] = await Promise.all([
    ChangeRequestsModel.find({
      status: "pending",
      type: "cancel",
      difference: { $lt: 0 },
    }),
    CarBookingsModel.find({
      status: "confirmed",
      "cancelRequest.status": "pending",
    }),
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
  const [found] = await transactions<{ amount: number; count: number }>(
    { $match: { status: "refund_pending" } },
    {
      $group: { _id: null, amount: { $sum: "$amount" }, count: { $sum: 1 } },
    },
  );
  return { amount: found?.amount ?? 0, count: found?.count ?? 0 };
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
  const search = q && { $regex: escapeRegex(q), $options: "i" };
  const kinds: Record<typeof tab, object> = {
    all: {},
    successful: { kind: "payment" },
    pending: { kind: "awaiting" },
    refunds: { kind: "refund" },
  };
  // A refund that still has to be sent stays in the list, however old it is.
  const match: PipelineStage.Match = {
    $match: {
      $and: [
        kinds[tab],
        { $or: [{ at }, { status: "refund_pending" }] },
        search
          ? {
              $or: [
                { number: search },
                { bookingNumber: search },
                { guestName: search },
              ],
            }
          : {},
      ],
    },
  };
  const [totals, awaiting, refundsToSend, [counted], rows] = await Promise.all([
    totalsByStatus(at.$gte, at.$lt),
    awaitingApproval(),
    toSend(),
    transactions<{ total: number }>(match, { $count: "total" }),
    transactions(
      match,
      { $sort: { at: -1, number: -1, bookingNumber: -1 } },
      { $skip: (page - 1) * PAGE_SIZE },
      { $limit: PAGE_SIZE },
    ),
  ]);
  const total = counted?.total ?? 0;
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
  const pending = {
    refunds: { $elemMatch: { _id: id.data, status: "pending" as const } },
  };
  const update = {
    $set: {
      "refunds.$.status": "done",
      "refunds.$.doneAt": new Date(),
      "refunds.$.doneBy": req.staff!.name,
    },
    $push: {
      activity: {
        type: "refund_sent",
        at: new Date(),
        staffName: req.staff!.name,
      },
    },
  };
  const done =
    (await BookingsModel.findOneAndUpdate(pending, update)) ??
    (await CarBookingsModel.findOneAndUpdate(pending, update));
  if (!done) {
    const [exists] = await transactions({
      $match: { _id: id.data, kind: "refund" },
    });
    throw exists
      ? new HttpError(409, "This refund was already sent")
      : new HttpError(404, "Refund not found");
  }
  res.json({ message: "Refund marked as sent" });
};
