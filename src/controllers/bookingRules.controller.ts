import { desc } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { count, create, find, pageOf, upsert } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import BookingRulesTable, {
  ON_REQUEST,
  getRules,
} from "../models/bookingRules.model";
import RuleChangesTable from "../models/ruleChanges.model";
import { time } from "../utils/apartmentInput";
import { HttpError } from "../utils/httpError";
import { pickDetail, requestLanguage } from "../utils/locale";

const whole = (min: number, max: number) => z.number().int().min(min).max(max);

export const rulesBody = z
  .object({
    checkInTime: time,
    checkOutTime: time,
    earlyCheckIn: z.enum(ON_REQUEST),
    lateCheckOut: z.enum(ON_REQUEST),
    guideHoursBefore: whole(0, 168),
    minStay: whole(1, 365),
    maxStay: whole(1, 365),
    maxDaysAhead: whole(1, 730),
    paymentMinutes: whole(5, 7 * 24 * 60),
    serviceFee: whole(0, 1_000_000),
    freeCancelHours: whole(0, 720),
    lateCancelNights: whole(0, 365),
    autoRefund: z.boolean(),
    refundDaysFrom: whole(0, 60),
    refundDaysTo: whole(1, 60),
    changeHours: whole(0, 720),
    extendUntilTime: time,
    autoApproveExtensions: z.boolean(),
    requireId: z.boolean(),
    idReviewHours: whole(1, 72),
    supportFrom: time,
    supportTo: time,
    autoPublishReviews: z.boolean(),
    arrivalReminderHours: z.array(whole(1, 168)).max(5),
    checkoutReminderTime: time,
    reviewRequestDays: whole(0, 30),
    carMinDays: whole(1, 365),
    carHoursFrom: time,
    carHoursTo: time,
    airportFee: whole(0, 1_000_000),
    driverDetailsHours: whole(0, 168),
    carFreeCancelHours: whole(0, 720),
    carLateCancelDays: whole(0, 365),
  })
  .partial();

const toResponse = (rules: Awaited<ReturnType<typeof getRules>>) => {
  const { _id, createdAt, updatedAt, ...values } = rules;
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
  await upsert(BookingRulesTable, { _id: "rules", ...input }, input);
  if (changes.length) {
    await create(RuleChangesTable, {
      at: new Date(),
      staffName: req.staff!.name,
      changes,
    });
  }
  res.json(toResponse(await getRules()));
};

const PAGE_SIZE = 20;

export const getRuleChangesQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
});

// Get Change Log Controller
export const getRuleChangesController = async (req: Request, res: Response) => {
  const { page } = getRuleChangesQuery.parse(req.query);
  const [changes, total] = await Promise.all([
    find(
      RuleChangesTable,
      {},
      { orderBy: [desc(RuleChangesTable._id)], ...pageOf(page, PAGE_SIZE) },
    ),
    count(RuleChangesTable),
  ]);
  res.json({ total, page, pages: Math.ceil(total / PAGE_SIZE), changes });
};

// Get Per-apartment Exceptions Controller (edited on the apartment's page)
export const getExceptionsController = async (req: Request, res: Response) => {
  const language = requestLanguage(req);
  const [apartments, rules] = await Promise.all([
    find(
      ApartmentsTable,
      {},
      { orderBy: [ApartmentsTable.sortOrder, ApartmentsTable._id] },
    ),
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
