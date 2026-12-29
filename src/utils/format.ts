import { Language } from "./locale";

const LOCALES: Record<string, string> = { ar: "ar-EG", en: "en-GB" };
const locale = (language: Language) => LOCALES[language] ?? language;
// Arabic and English say am and pm. Other languages follow their own habit.
const hour12 = (language: Language) => (language in LOCALES ? true : undefined);

export const formatDay = (day: string, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(new Date(`${day}T00:00:00Z`));

export const formatClock = (time: string, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    hour: "numeric",
    minute: "2-digit",
    hour12: hour12(language),
    timeZone: "UTC",
  }).format(new Date(`2000-01-01T${time}:00Z`));

export const formatMoment = (at: Date, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: hour12(language),
    timeZone: "Africa/Cairo",
  }).format(at);

export const formatNumber = (value: number, language: Language) =>
  value.toLocaleString(language === "en" ? "en-US" : locale(language));

export const formatMoney = (amount: number, language: Language) =>
  language === "ar"
    ? `${formatNumber(amount, language)} جنيه`
    : `EGP ${formatNumber(amount, language)}`;
