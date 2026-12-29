import ApartmentsModel from "../models/apartments.model";
import AppVisitsModel from "../models/appVisits.model";
import AreasModel from "../models/areas.model";
import BookingsModel from "../models/bookings.model";
import CarBookingsModel from "../models/carBookings.model";
import { Language, pickText } from "./locale";
import { Period, between } from "./periods";
import {
  MOVED,
  SIGNED_AMOUNT,
  Transaction,
  totalsByStatus,
  transactions,
} from "./transactions";

const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const share = (part: number, whole: number) =>
  whole ? Math.min(100, Math.round((part / whole) * 100)) : 0;

// Bookings whose first payment arrived in the period and that weren't cancelled.
export const soldBookings = async (period: Period) => {
  const sold = {
    status: "confirmed" as const,
    "payments.0.at": between(period),
  };
  const [stays, cars] = await Promise.all([
    BookingsModel.find(sold),
    CarBookingsModel.countDocuments(sold),
  ]);
  return { stays, cars };
};

export const revenueByType = async (period: Period) => {
  const rows = await transactions<{
    _id: Transaction["bookingType"];
    amount: number;
  }>(
    { $match: { at: between(period), ...MOVED } },
    { $group: { _id: "$bookingType", amount: { $sum: SIGNED_AMOUNT } } },
  );
  const of = (type: Transaction["bookingType"]) =>
    rows.find(({ _id }) => _id === type)?.amount ?? 0;
  const [apartments, cars] = [of("apartment"), of("car")];
  return { total: apartments + cars, apartments, cars };
};

const revenueBySource = async (period: Period, language: Language) => {
  const [rows, apartments, areas] = await Promise.all([
    transactions<{
      _id: { type: Transaction["bookingType"]; unitId: unknown };
      amount: number;
    }>(
      { $match: { at: between(period), ...MOVED } },
      {
        $group: {
          _id: {
            type: "$bookingType",
            unitId: {
              $cond: [{ $eq: ["$bookingType", "car"] }, null, "$unitId"],
            },
          },
          amount: { $sum: SIGNED_AMOUNT },
        },
      },
    ),
    ApartmentsModel.find({}, { areaId: 1 }),
    AreasModel.find(),
  ]);
  const areaOf = new Map(apartments.map((a) => [a.id, String(a.areaId ?? "")]));
  const sources = new Map<string, number>();
  rows.forEach(({ _id, amount }) => {
    const key =
      _id.type === "car" ? "cars" : (areaOf.get(String(_id.unitId)) ?? "");
    sources.set(key, (sources.get(key) ?? 0) + amount);
  });
  return [...sources]
    .map(([key, amount]) => {
      const area = areas.find(({ id }) => id === key);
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
  const rows = await transactions<{ _id: string | null; amount: number }>(
    { $match: { at: between(period), status: "successful" } },
    { $group: { _id: "$method", amount: { $sum: "$amount" } } },
    { $sort: { amount: -1, _id: 1 } },
  );
  const total = rows.reduce((sum, { amount }) => sum + amount, 0);
  return rows.map(({ _id, amount }) => ({
    method: _id,
    amount,
    percent: share(amount, total),
  }));
};

const appUse = async (period: Period) => {
  const devices = await AppVisitsModel.aggregate<{
    platform: "ios" | "android";
    viewed: boolean;
  }>([
    { $match: { day: { $gte: period.from, $lt: period.to } } },
    {
      $group: {
        _id: "$deviceId",
        platform: { $last: "$platform" },
        viewed: { $max: "$viewed" },
      },
    },
  ]);
  const madeInApp = { source: "app" as const, createdAt: between(period) };
  const paid = { ...madeInApp, "payments.0": { $exists: true } };
  const counts = await Promise.all([
    BookingsModel.countDocuments(madeInApp),
    CarBookingsModel.countDocuments(madeInApp),
    BookingsModel.countDocuments(paid),
    CarBookingsModel.countDocuments(paid),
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
  const at = between(current);
  const before = between(previous);
  const [money, previousMoney, sold, sources, methods, use] = await Promise.all(
    [
      totalsByStatus(at.$gte, at.$lt),
      totalsByStatus(before.$gte, before.$lt),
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
