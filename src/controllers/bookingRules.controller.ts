import { Request, Response } from "express";
import { z } from "zod";
import ApartmentsModel from "../models/apartments.model";
import BookingRulesModel, {
  ON_REQUEST,
  getRules,
} from "../models/bookingRules.model";
import RuleChangesModel from "../models/ruleChanges.model";
import { time } from "../utils/apartmentInput";
import { HttpError } from "../utils/httpError";
import { pickDetail, requestLanguage } from "../utils/locale";

const count = (min: number, max: number) => z.number().int().min(min).max(max);

export const rulesBody = z
  .object({
    checkInTime: time,
    checkOutTime: time,
    earlyCheckIn: z.enum(ON_REQUEST),
    lateCheckOut: z.enum(ON_REQUEST),
    guideHoursBefore: count(0, 168),
    minStay: count(1, 365),
    maxStay: count(1, 365),
    maxDaysAhead: count(1, 730),
    paymentMinutes: count(5, 7 * 24 * 60),
    serviceFee: count(0, 1_000_000),
    freeCancelHours: count(0, 720),
    lateCancelNights: count(0, 365),
    autoRefund: z.boolean(),
    refundDaysFrom: count(0, 60),
    refundDaysTo: count(1, 60),
    changeHours: count(0, 720),
    extendUntilTime: time,
    autoApproveExtensions: z.boolean(),
    requireId: z.boolean(),
    idReviewHours: count(1, 72),
    supportFrom: time,
    supportTo: time,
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
  const current = toResponse(await getRules());
  const old: Record<string, unknown> = current;
  const next = { ...current, ...input };
  if (next.minStay > next.maxStay) {
    throw new HttpError(400, "The minimum stay is longer than the maximum");
  }
  if (next.refundDaysFrom > next.refundDaysTo) {
    throw new HttpError(
      400,
      "The shortest refund time is longer than the longest",
    );
  }
  const changes = Object.entries(input)
    .filter(([rule, to]) => JSON.stringify(old[rule]) !== JSON.stringify(to))
    .map(([rule, to]) => ({ rule, from: old[rule], to }));
  const rules = await BookingRulesModel.findByIdAndUpdate(
    "rules",
    { $set: input },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
  );
  if (changes.length) {
    await RuleChangesModel.create({
      at: new Date(),
      staffName: req.staff!.name,
      changes,
    });
  }
  res.json(toResponse(rules));
};

const PAGE_SIZE = 20;

export const getRuleChangesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

// Get Change Log Controller
export const getRuleChangesController = async (req: Request, res: Response) => {
  const { page } = getRuleChangesQuery.parse(req.query);
  const [changes, total] = await Promise.all([
    RuleChangesModel.find()
      .sort({ _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
    RuleChangesModel.countDocuments(),
  ]);
  res.json({ total, page, pages: Math.ceil(total / PAGE_SIZE), changes });
};

// Get Per-apartment Exceptions Controller (edited on the apartment's page)
export const getExceptionsController = async (req: Request, res: Response) => {
  const language = requestLanguage(req);
  const [apartments, rules] = await Promise.all([
    ApartmentsModel.find().sort({ sortOrder: 1, _id: 1 }),
    getRules(),
  ]);
  const list = apartments.map((apartment) => {
    const { checkInGuide: guide, minStay } = apartment;
    const own = {
      checkInTime: guide?.checkInTime,
      checkOutTime: guide?.checkOutTime,
      guideHoursBefore: guide?.sendHoursBefore,
      // The general minimum still applies when it is the longer one.
      minStay: minStay > rules.minStay ? minStay : null,
    };
    return {
      _id: apartment._id,
      title: pickDetail(apartment.details, language)?.title,
      rules: Object.fromEntries(
        Object.entries(own).filter(
          ([rule, value]) =>
            value !== null &&
            value !== undefined &&
            value !== rules[rule as keyof typeof own],
        ),
      ),
    };
  });
  res.json(list.filter(({ rules: own }) => Object.keys(own).length));
};
