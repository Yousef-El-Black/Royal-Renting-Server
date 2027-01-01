import { Request } from "express";
import {
  CONTENT,
  CONTENT_KEYS,
  ContentKey,
  ContentOf,
} from "../config/content";
import { RULE_TOKENS, RuleToken } from "../config/ruleTokens";
import { find as findRows, findById } from "../db/queries";
import { BookingRules, getRules } from "../models/bookingRules.model";
import ContentTable from "../models/content.model";
import { HttpError } from "./httpError";
import { isId } from "./objectId";
import { imageExists, imageUrl } from "./images";
import { Language, commonLanguage } from "./locale";
import { formatClock, formatMoney, formatNumber } from "./format";

export const originalContent = <K extends ContentKey>(key: K) =>
  CONTENT[key].original as unknown as ContentOf<K>;

// What the app shows now.
export const getContent = async <K extends ContentKey>(key: K) => {
  const saved = await findById(ContentTable, key);
  return (saved?.published ?? originalContent(key)) as ContentOf<K>;
};

export const ruleText = (
  token: RuleToken,
  rules: BookingRules,
  language: Language,
) => {
  const value = rules[token];
  if (typeof value === "string") return formatClock(value, language);
  if (token === "airportFee") return formatMoney(value, language);
  return formatNumber(value, language);
};

// Fills in "{freeCancelHours}" and leaves the app's own variables as they are.
export const fillRules = (
  text: string,
  rules: BookingRules,
  language: Language,
) =>
  text.replace(/\{([^{}]+)\}/g, (match, name: string) => {
    const token = RULE_TOKENS.find((item) => item === name);
    return token ? ruleText(token, rules, language) : match;
  });

const isText = (value: object): value is Record<string, string> =>
  "ar" in value && typeof value.ar === "string" && "en" in value;

// Turns { ar, en, ... } into one text and photo ids into links.
const localize = (
  req: Request,
  value: unknown,
  rules: BookingRules,
  language: Language,
): unknown => {
  if (Array.isArray(value)) {
    return value.map((item) => localize(req, item, rules, language));
  }
  if (!value || typeof value !== "object" || value instanceof Date)
    return value;
  if (isText(value)) {
    const used = commonLanguage(language, value);
    return fillRules(value[used] ?? "", rules, used);
  }
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) =>
      key === "imageId"
        ? ["image", item ? imageUrl(req, String(item)) : null]
        : [key, localize(req, item, rules, language)],
    ),
  );
};

const isOn = ({
  visible,
  showFrom,
  showUntil,
}: {
  visible: boolean;
  showFrom?: string | null;
  showUntil?: string | null;
}) => {
  const now = Date.now();
  return (
    visible &&
    (!showFrom || Date.parse(showFrom) <= now) &&
    (!showUntil || now < Date.parse(showUntil))
  );
};

// Everything the app needs when it opens, in one answer.
export const toAppContent = async (req: Request, language: Language) => {
  const [saved, rules] = await Promise.all([
    findRows(ContentTable),
    getRules(),
  ]);
  const find = <K extends ContentKey>(key: K) => {
    const document = saved.find(({ _id }) => _id === key);
    return {
      value: (document?.published ?? originalContent(key)) as ContentOf<K>,
      version: document?.version ?? 1,
      publishedAt: document?.publishedAt ?? null,
    };
  };
  const { messaging: _messaging, ...sections } = Object.fromEntries(
    CONTENT_KEYS.map((key) => [key, find(key).value]),
  ) as { [K in ContentKey]: ContentOf<K> };
  const policies = find("policies");
  const { whatsapp } = find("messaging").value;
  return localize(
    req,
    {
      ...sections,
      home: sections.home.filter(isOn),
      welcome: sections.identity.welcomeScreens
        ? sections.welcome.filter(isOn)
        : [],
      houseRules: sections.houseRules.filter(isOn).map(({ text }) => text),
      faq: sections.faq.filter(isOn),
      policies: {
        version: policies.version,
        publishedAt: policies.publishedAt,
        askToAcceptAgain: policies.value.askToAcceptAgain,
        items: policies.value.items.filter(({ body }) =>
          Object.values(body).some(Boolean),
        ),
      },
      whatsappMessage: whatsapp.on ? whatsapp.message : null,
    },
    rules,
    language,
  );
};

export const contentImages = (value: unknown): string[] => {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, item]) =>
    key === "imageId" && typeof item === "string"
      ? [item]
      : contentImages(item),
  );
};

export const checkImages = async (value: unknown) => {
  for (const id of new Set(contentImages(value))) {
    if (!isId(id) || !(await imageExists(id))) {
      throw new HttpError(400, "Upload the photo first");
    }
  }
};
