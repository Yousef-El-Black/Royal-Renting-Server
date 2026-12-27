import { Language } from "./locale";

const locale = (language: Language) => (language === "ar" ? "ar-EG" : "en-GB");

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
    hour12: true,
    timeZone: "UTC",
  }).format(new Date(`2000-01-01T${time}:00Z`));

export const formatMoment = (at: Date, language: Language) =>
  new Intl.DateTimeFormat(locale(language), {
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Africa/Cairo",
  }).format(at);

export const formatMoney = (amount: number, language: Language) =>
  language === "ar"
    ? `${amount.toLocaleString("ar-EG")} جنيه`
    : `EGP ${amount.toLocaleString("en-US")}`;
