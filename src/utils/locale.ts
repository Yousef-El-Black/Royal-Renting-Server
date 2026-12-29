import { Request } from "express";
import { z } from "zod";

// A two-letter code, such as "ar", "en" or "fr".
export type Language = string;

declare global {
  namespace Express {
    interface Request {
      language?: Language;
    }
  }
}

// The same words in several languages. Arabic and English are always there in
// what staff save, and any other language can be added next to them.
export type LocalText = { [language: string]: string | null | undefined };

const names = new Intl.DisplayNames(["en"], {
  type: "language",
  fallback: "none",
});

const isLanguage = (code: string) =>
  /^[a-z]{2}$/.test(code) && Boolean(names.of(code));

export const languageCode = z
  .string()
  .trim()
  .toLowerCase()
  .refine(isLanguage, "Use a two-letter language code like fr")
  .describe("A two-letter language code, such as ar, en or fr");

// "fr-FR" is French too. Without a usable header, it's English.
export const headerLanguage = (req: Request): Language => {
  const code = (req.get("X-Locale") ?? "")
    .trim()
    .toLowerCase()
    .split(/[-_]/)[0];
  return isLanguage(code) ? code : "en";
};

// Set by middleware/language.ts, and always a language the app offers.
export const requestLanguage = (req: Request): Language => req.language ?? "en";

// A text can be missing in a language that was added later. Then the English
// one is used, and after it the Arabic one.
const inOrder = (language: Language) => [language, "en", "ar"];

// The first language in which all of these texts exist, so that a title and
// the dates inside its message never come in two languages.
export const commonLanguage = (
  language: Language,
  ...texts: (LocalText | null | undefined)[]
): Language =>
  inOrder(language).find((code) => texts.every((text) => text?.[code])) ?? "en";

export const pickText = (
  text: LocalText | null | undefined,
  language: Language,
): string => text?.[commonLanguage(language, text)] ?? "";

export const pickDetail = <T extends { lang: string }>(
  details: T[] | undefined,
  language: Language,
): T | undefined =>
  inOrder(language)
    .map((code) => details?.find(({ lang }) => lang === code))
    .find(Boolean) ?? details?.[0];

export const checkLanguages = (value: object, ctx: z.core.$RefinementCtx) => {
  for (const code of Object.keys(value)) {
    if (!isLanguage(code)) {
      ctx.addIssue({
        code: "custom",
        path: [code],
        message: "Use a two-letter language code like fr",
      });
    }
  }
};

// What staff send: Arabic and English, and any other language if they want.
export const localText = (max: number, min = 0) =>
  z
    .object({
      ar: z.string().trim().min(min).max(max),
      en: z.string().trim().min(min).max(max),
    })
    .catchall(z.string().trim().max(max))
    .superRefine(checkLanguages)
    .describe("Arabic, English and any other language, by its code");

const RIGHT_TO_LEFT = ["ar", "dv", "fa", "he", "ps", "sd", "ug", "ur", "yi"];

export const describeLanguage = (code: Language) => ({
  code,
  // In its own language, as a language picker shows it.
  name: new Intl.DisplayNames([code], { type: "language" }).of(code) ?? code,
  englishName: names.of(code) ?? code,
  direction: RIGHT_TO_LEFT.includes(code) ? "rtl" : "ltr",
});
