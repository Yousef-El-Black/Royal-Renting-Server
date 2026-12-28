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

export const todayInCairo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(
    new Date(),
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
  const nights = Array.from(
    { length: countNights(checkIn, checkOut) },
    (_, index) => {
      const date = addDays(checkIn, index);
      return { date, price: nightPrice(rules, date) };
    },
  );
  return {
    nights,
    total: nights.reduce((sum, night) => sum + night.price, 0),
  };
};
