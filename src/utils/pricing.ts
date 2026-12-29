type SeasonalPrice = {
  from: string;
  to: string;
  price: number;
  weekendPrice?: number | null;
};

export type PriceRules = {
  price: number;
  weekendPrice?: number | null;
  weekendNights: number[];
  seasonalPrices: SeasonalPrice[];
};

const DAY_MS = 24 * 60 * 60 * 1000;

// Dates are plain "YYYY-MM-DD" days, so time zones can't shift a night.
export const isDay = (value: string) => {
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
  );
};

export const addDays = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY_MS)
    .toISOString()
    .slice(0, 10);

export const countNights = (checkIn: string, checkOut: string) =>
  Math.round((Date.parse(checkOut) - Date.parse(checkIn)) / DAY_MS);

export const cairoDay = (at: Date) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(at);

export const todayInCairo = () => cairoDay(new Date());

const cairoOffset = (at: number) => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Africa/Cairo",
    timeZoneName: "longOffset",
  }).formatToParts(at);
  const name = parts.find(({ type }) => type === "timeZoneName")!.value;
  const [, sign, hours, minutes] = name.match(/([+-])(\d\d):(\d\d)/)!;
  return (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes));
};

// The moment a clock in Cairo shows this day and time, in summer or winter.
export const cairoTime = (day: string, time: string) => {
  const utc = Date.parse(`${day}T${time}:00Z`);
  const guess = utc - cairoOffset(utc) * 60_000;
  return new Date(utc - cairoOffset(guess) * 60_000);
};

export const listDays = (from: string, to: string) =>
  Array.from({ length: Math.max(0, countNights(from, to)) }, (_, index) =>
    addDays(from, index),
  );

export const nightPrice = (rules: PriceRules, day: string) => {
  // "YYYY-MM-DD" days sort the same way as text.
  const season = rules.seasonalPrices.find(
    ({ from, to }) => from <= day && day <= to,
  );
  const { price, weekendPrice } = season ?? rules;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  return rules.weekendNights.includes(weekday)
    ? (weekendPrice ?? price)
    : price;
};

export const priceStay = (
  rules: PriceRules,
  checkIn: string,
  checkOut: string,
) => {
  const nights = listDays(checkIn, checkOut).map((date) => ({
    date,
    price: nightPrice(rules, date),
  }));
  return {
    nights,
    total: nights.reduce((sum, night) => sum + night.price, 0),
  };
};
