import { and, asc, desc, eq, gte, isNotNull, lt, sql } from "drizzle-orm";
import { db } from "../db";
import { count, find, within } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import AppVisitsTable from "../models/appVisits.model";
import AreasTable from "../models/areas.model";
import BookingsTable from "../models/bookings.model";
import CarBookingsTable from "../models/carBookings.model";
import { Language, pickText } from "./locale";
import { Period, between } from "./periods";
import {
  MOVED,
  SIGNED_TOTAL,
  TOTAL,
  TRANSACTIONS,
  Transaction,
  firstPaidAt,
  totalsByStatus,
} from "./transactions";

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const share = (part: number, whole: number) =>
  whole ? Math.min(100, Math.round((part / whole) * 100)) : 0;

// Bookings whose first payment arrived in the period and that weren't cancelled.
export const soldBookings = async (period: Period) => {
  const sold = (table: typeof BookingsTable | typeof CarBookingsTable) => [
    eq(table.status, "confirmed"),
    within(firstPaidAt(table), between(period)),
  ];
  const [stays, cars] = await Promise.all([
    find(BookingsTable, sold(BookingsTable)),
    count(CarBookingsTable, sold(CarBookingsTable)),
  ]);
  return { stays, cars };
};

export const revenueByType = async (period: Period) => {
  const rows = await db
    .select({ type: TRANSACTIONS.bookingType, amount: SIGNED_TOTAL })
    .from(TRANSACTIONS)
    .where(and(within(TRANSACTIONS.at, between(period)), MOVED))
    .groupBy(TRANSACTIONS.bookingType);
  const of = (wanted: Transaction["bookingType"]) =>
    rows.find(({ type }) => type === wanted)?.amount ?? 0;
  const [apartments, cars] = [of("apartment"), of("car")];
  return { total: apartments + cars, apartments, cars };
};

const revenueBySource = async (period: Period, language: Language) => {
  const [rows, apartments, areas] = await Promise.all([
    db
      .select({
        type: TRANSACTIONS.bookingType,
        unitId: TRANSACTIONS.unitId,
        amount: SIGNED_TOTAL,
      })
      .from(TRANSACTIONS)
      .where(and(within(TRANSACTIONS.at, between(period)), MOVED))
      .groupBy(TRANSACTIONS.bookingType, TRANSACTIONS.unitId),
    find(ApartmentsTable),
    find(AreasTable),
  ]);
  const areaOf = new Map(apartments.map((a) => [a._id, a.areaId ?? ""]));
  const sources = new Map<string, number>();
  rows.forEach(({ type, unitId, amount }) => {
    const key = type === "car" ? "cars" : (areaOf.get(unitId) ?? "");
    sources.set(key, (sources.get(key) ?? 0) + amount);
  });
  return [...sources]
    .map(([key, amount]) => {
      const area = areas.find(({ _id }) => _id === key);
      return {
        // "other" is an apartment without an area, or one that was deleted.
        type: key === "cars" ? "cars" : area ? "area" : "other",
        areaId: area?._id ?? null,
        name: pickText(area?.name, language) || null,
        amount,
      };
    })
    .sort((a, b) => b.amount - a.amount);
};

const paymentMethods = async (period: Period) => {
  const rows = await db
    .select({ method: TRANSACTIONS.method, amount: TOTAL })
    .from(TRANSACTIONS)
    .where(
      and(
        within(TRANSACTIONS.at, between(period)),
        eq(TRANSACTIONS.status, "successful"),
      ),
    )
    .groupBy(TRANSACTIONS.method)
    .orderBy(desc(TOTAL), asc(TRANSACTIONS.method));
  const total = rows.reduce((sum, { amount }) => sum + amount, 0);
  return rows.map(({ method, amount }) => ({
    method,
    amount,
    percent: share(amount, total),
  }));
};

const appUse = async (period: Period) => {
  const devices = await db
    .select({
      // The latest one, if a phone ever sends both.
      platform: sql`substring_index(group_concat(${AppVisitsTable.platform} order by ${AppVisitsTable.day} desc), ',', 1)`,
      viewed: sql`max(${AppVisitsTable.viewed})`.mapWith(Boolean),
    })
    .from(AppVisitsTable)
    .where(
      and(
        gte(AppVisitsTable.day, period.from),
        lt(AppVisitsTable.day, period.to),
      ),
    )
    .groupBy(AppVisitsTable.deviceId);
  const made = (table: typeof BookingsTable | typeof CarBookingsTable) =>
    and(eq(table.source, "app"), within(table.createdAt, between(period)));
  const paid = (table: typeof BookingsTable | typeof CarBookingsTable) =>
    and(made(table), isNotNull(firstPaidAt(table)));
  const counts = await Promise.all([
    count(BookingsTable, made(BookingsTable)),
    count(CarBookingsTable, made(CarBookingsTable)),
    count(BookingsTable, paid(BookingsTable)),
    count(CarBookingsTable, paid(CarBookingsTable)),
  ]);
  const viewed = devices.filter((device) => device.viewed).length;
  const iphones = devices.filter(({ platform }) => platform === "ios").length;
  const started = counts[0] + counts[1];
  const paidCount = counts[2] + counts[3];
  return {
    funnel: [
      { step: "opened", count: devices.length, percent: null },
      { step: "viewed", count: viewed, percent: share(viewed, devices.length) },
      { step: "started", count: started, percent: share(started, viewed) },
      { step: "paid", count: paidCount, percent: share(paidCount, started) },
    ],
    devices: {
      ios: share(iphones, devices.length),
      android: devices.length ? 100 - share(iphones, devices.length) : 0,
    },
  };
};

export const buildReport = async (
  { current, previous }: { current: Period; previous: Period },
  language: Language,
) => {
  const [money, previousMoney, sold, sources, methods, use] = await Promise.all(
    [
      totalsByStatus(between(current)),
      totalsByStatus(between(previous)),
      soldBookings(current),
      revenueBySource(current, language),
      paymentMethods(current),
      appUse(current),
    ],
  );
  const nights = sold.stays.flatMap((booking) => booking.nights);
  const nightsValue = nights.reduce((sum, { price }) => sum + price, 0);
  return {
    period: current,
    previousPeriod: previous,
    netRevenue: money.netRevenue,
    previousNetRevenue: previousMoney.netRevenue,
    collected: money.collected.amount,
    refunded: money.refunded.amount,
    apartmentBookings: sold.stays.length,
    carBookings: sold.cars,
    nightsBooked: nights.length,
    averageNightlyRate: nights.length
      ? Math.round(nightsValue / nights.length)
      : 0,
    averageStay: sold.stays.length
      ? oneDecimal(nights.length / sold.stays.length)
      : 0,
    revenueBySource: sources,
    paymentMethods: methods,
    ...use,
  };
};

export type Report = Awaited<ReturnType<typeof buildReport>>;
