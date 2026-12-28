import { Request, Response } from "express";
import { z } from "zod";
import BookingRulesModel, { getRules } from "../models/bookingRules.model";
import { time } from "../utils/apartmentInput";
import { HttpError } from "../utils/httpError";

const count = (min: number, max: number) => z.number().int().min(min).max(max);

const rulesBody = z
  .object({
    checkInTime: time,
    checkOutTime: time,
    guideHoursBefore: count(0, 168),
    minStay: count(1, 365),
    maxStay: count(1, 365),
    maxDaysAhead: count(1, 730),
    paymentMinutes: count(5, 7 * 24 * 60),
    serviceFee: count(0, 1_000_000),
    freeCancelHours: count(0, 720),
    lateCancelNights: count(0, 365),
    autoRefund: z.boolean(),
    changeHours: count(0, 720),
    extendUntilTime: time,
    autoApproveExtensions: z.boolean(),
    requireId: z.boolean(),
    autoPublishReviews: z.boolean(),
    arrivalReminderHours: z.array(count(1, 168)).max(5),
    checkoutReminderTime: time,
    reviewRequestDays: count(0, 30),
    carMinDays: count(1, 365),
    carHoursFrom: time,
    carHoursTo: time,
    airportFee: count(0, 1_000_000),
    driverDetailsHours: count(0, 168),
    carFreeCancelHours: count(0, 720),
    carLateCancelDays: count(0, 365),
  })
  .partial();

const toResponse = (rules: Awaited<ReturnType<typeof getRules>>) => {
  const { _id, __v, createdAt, updatedAt, ...values } = rules.toObject();
  return values;
};

// Get Booking Rules Controller
export const getRulesController = async (_req: Request, res: Response) => {
  res.json(toResponse(await getRules()));
};

// Update Booking Rules Controller
export const updateRulesController = async (req: Request, res: Response) => {
  const input = rulesBody.parse(req.body);
  const next = { ...toResponse(await getRules()), ...input };
  if (next.minStay > next.maxStay) {
    throw new HttpError(400, "The minimum stay is longer than the maximum");
  }
  const rules = await BookingRulesModel.findByIdAndUpdate(
    "rules",
    { $set: input },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
  res.json(toResponse(rules));
};
