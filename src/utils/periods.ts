import { z } from "zod";
import { day } from "./apartmentInput";
import { HttpError } from "./httpError";
import { addDays, cairoTime, countNights, todayInCairo } from "./pricing";

export const periodQuery = z.object({
  period: z
    .enum(["week", "month", "quarter", "year", "custom"])
    .default("month"),
  // The first and last day, for "custom".
  from: day.optional(),
  to: day.optional(),
});

// "to" is the day after the last one.
export type Period = { from: string; to: string };

const addMonths = (month: string, months: number) => {
  const date = new Date(`${month.slice(0, 7)}-01T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString().slice(0, 10);
};

export const monthPeriod = (monthsAgo = 0): Period => {
  const from = addMonths(todayInCairo(), -monthsAgo);
  return { from, to: addMonths(from, 1) };
};

const customPeriod = (from?: string, to?: string) => {
  if (!from || !to || from > to) {
    throw new HttpError(400, "Choose the first and last day");
  }
  const days = countNights(from, to) + 1;
  if (days > 732) throw new HttpError(400, "Choose two years at most");
  return {
    current: { from, to: addDays(to, 1) },
    previous: { from: addDays(from, -days), to: from },
  };
};

// The chosen period and the one before it, to compare with.
export const readPeriod = (query: z.infer<typeof periodQuery>) => {
  const today = todayInCairo();
  const { from: month, to: nextMonth } = monthPeriod();
  const build = (from: string, to: string, previousFrom: string) => ({
    current: { from, to },
    previous: { from: previousFrom, to: from },
  });
  switch (query.period) {
    case "week": {
      // Weeks start on Saturday in Egypt.
      const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
      const start = addDays(today, -((weekday + 1) % 7));
      return build(start, addDays(start, 7), addDays(start, -7));
    }
    case "month":
      return build(month, nextMonth, addMonths(month, -1));
    case "quarter":
      return build(addMonths(month, -2), nextMonth, addMonths(month, -5));
    case "year": {
      const start = `${today.slice(0, 4)}-01-01`;
      return build(start, addMonths(start, 12), addMonths(start, -12));
    }
    case "custom":
      return customPeriod(query.from, query.to);
  }
};

// The period as moments, for fields that are saved as a date and time.
export const between = ({ from, to }: Period) => ({
  $gte: cairoTime(from, "00:00"),
  $lt: cairoTime(to, "00:00"),
});
