import { Request, Response } from "express";
import { QueryFilter } from "mongoose";
import { z } from "zod";
import { RULE_TOKENS, usedTokens } from "../config/ruleTokens";
import AppTextsModel, {
  AppText,
  TEXT_SECTIONS,
} from "../models/appTexts.model";
import { getRules } from "../models/bookingRules.model";
import { fillRules } from "../utils/content";
import { HttpError } from "../utils/httpError";
import {
  LocalText,
  checkLanguages,
  commonLanguage,
  languageCode,
  pickText,
  requestLanguage,
} from "../utils/locale";
import { offeredLanguages } from "../utils/languages";

const PAGE_SIZE = 20;
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = z.string().trim().max(2000);

type Words = { ar: string; en: string; [language: string]: string };
const words = (value?: LocalText | null): Words => ({
  ar: "",
  en: "",
  ...(value as Partial<Words> | undefined),
});
const same = (a: Words, b: Words) =>
  Object.keys({ ...a, ...b }).every(
    (code) => (a[code] ?? "") === (b[code] ?? ""),
  );

// Get App Texts Controller (every word, by its key)
export const getAppTextsController = async (req: Request, res: Response) => {
  const language = requestLanguage(req);
  const [texts, rules] = await Promise.all([
    AppTextsModel.find().lean(),
    getRules(),
  ]);
  res.vary("X-Locale");
  res.json(
    Object.fromEntries(
      texts.map(({ _id, published }) => {
        const used = commonLanguage(language, published);
        return [_id, fillRules(published?.[used] ?? "", rules, used)];
      }),
    ),
  );
};

const isLinked = (value: Words) =>
  usedTokens(Object.values(value).join(" ")).some((token) =>
    (RULE_TOKENS as readonly string[]).includes(token),
  );

const toView = (text: AppText) => {
  const current = words(text.draft ?? text.published);
  return {
    ...current,
    key: text._id,
    section: text.section,
    name: text.name,
    place: text.place,
    original: words(text.original),
    status: text.draft ? "edited" : isLinked(current) ? "linked" : "published",
  };
};

export const manageAppTextsQuery = z.object({
  tab: z.enum(["all", "untranslated", "edited"]).default("all"),
  section: z.enum(TEXT_SECTIONS).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
});

// Manage App Texts Controller
export const manageAppTextsController = async (req: Request, res: Response) => {
  const { tab, section, q, page } = manageAppTextsQuery.parse(req.query);
  const languages = [...new Set(["ar", "en", ...(await offeredLanguages())])];
  const search = q && { $regex: escapeRegex(q), $options: "i" };
  const empty = (field: string) => ({
    $or: languages.map((code) => ({
      [`${field}.${code}`]: { $in: ["", null] },
    })),
  });
  const tabs: Record<typeof tab, QueryFilter<AppText>> = {
    all: {},
    untranslated: {
      $or: [
        { draft: null, ...empty("published") },
        { draft: { $ne: null }, ...empty("draft") },
      ],
    },
    edited: { draft: { $ne: null } },
  };
  const filter: QueryFilter<AppText> = {
    $and: [
      tabs[tab],
      section ? { section } : {},
      search
        ? {
            $or: [
              "_id",
              "name",
              ...languages.flatMap((code) => [
                `published.${code}`,
                `draft.${code}`,
              ]),
            ].map((field) => ({ [field]: search })),
          }
        : {},
    ],
  };
  const [texts, total, counts, edited] = await Promise.all([
    AppTextsModel.find(filter)
      .sort({ sortOrder: 1, _id: 1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    AppTextsModel.countDocuments(filter),
    AppTextsModel.aggregate<{ _id: string; count: number }>([
      { $group: { _id: "$section", count: { $sum: 1 } } },
    ]),
    AppTextsModel.countDocuments(tabs.edited),
  ]);
  res.json({
    sections: TEXT_SECTIONS.map((key) => ({
      key,
      count: counts.find(({ _id }) => _id === key)?.count ?? 0,
    })),
    waitingToPublish: edited,
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    texts: texts.map(toView),
  });
};

export const updateAppTextBody = z.record(languageCode, word);

// Update App Text Controller (saved as a draft until it's published)
export const updateAppTextController = async (req: Request, res: Response) => {
  const input = updateAppTextBody.parse(req.body);
  const text = await AppTextsModel.findById(String(req.params.key));
  if (!text) throw new HttpError(404, "Text not found");
  const next = { ...words(text.draft ?? text.published), ...input };
  // The app fills its own variables, such as {name}, so none may get lost.
  const own = (value: string) =>
    [...new Set(usedTokens(value))]
      .filter((token) => !(RULE_TOKENS as readonly string[]).includes(token))
      .sort()
      .join(", ");
  for (const language of Object.keys(next)) {
    // A text without a translation yet is compared with the other language.
    const original = own(pickText(text.original, language));
    if (next[language] && own(next[language]) !== original) {
      throw new HttpError(
        400,
        original
          ? `Keep these in the text: ${original}`
          : "This text can only use the values of Times and rules",
        { language },
      );
    }
  }
  text.set("draft", same(next, words(text.published)) ? undefined : next);
  await text.save();
  res.json(toView(text.toObject()));
};

// Publish App Texts Controller (every edited text)
export const publishAppTextsController = async (
  _req: Request,
  res: Response,
) => {
  const { modifiedCount } = await AppTextsModel.updateMany(
    { draft: { $ne: null } },
    [{ $set: { published: "$draft" } }, { $unset: "draft" }],
    { updatePipeline: true },
  );
  res.json({ published: modifiedCount });
};

export const restoreAppTextsBody = z.object({
  keys: z.array(z.string()).min(1).max(2000),
});

// Restore App Texts Controller (the original words, as drafts)
export const restoreAppTextsController = async (
  req: Request,
  res: Response,
) => {
  const { keys } = restoreAppTextsBody.parse(req.body);
  const texts = await AppTextsModel.find({ _id: { $in: keys } });
  for (const text of texts) {
    // Translations that the app's own list doesn't have are kept.
    const original = {
      ...words(text.draft ?? text.published),
      ...words(text.original),
    };
    text.set(
      "draft",
      same(original, words(text.published)) ? undefined : original,
    );
    await text.save();
  }
  res.json(texts.map((text) => toView(text.toObject())));
};

export const importAppTextsBody = z.object({
  texts: z
    .array(
      z
        .object({
          key: z.string().regex(/^[\w.-]{1,100}$/),
          section: z.enum(TEXT_SECTIONS),
          name: z.string().trim().min(1).max(100),
          place: z.string().trim().max(100).default(""),
          ar: word.default(""),
          en: word.default(""),
        })
        // Any other language, as in "fr": "Continuer".
        .catchall(word)
        .superRefine(({ key, section, name, place, ...rest }, ctx) =>
          checkLanguages(rest, ctx),
        ),
    )
    .min(1)
    .max(2000)
    .refine(
      (list) => new Set(list.map(({ key }) => key)).size === list.length,
      "The same key is there twice",
    ),
});

// Import App Texts Controller (the list in the app's code)
export const importAppTextsController = async (req: Request, res: Response) => {
  const { texts } = importAppTextsBody.parse(req.body);
  const saved = new Map(
    (await AppTextsModel.find().lean()).map((text) => [text._id, text]),
  );
  let added = 0;
  await AppTextsModel.bulkWrite(
    texts.map(({ key, section, name, place, ...original }, sortOrder) => {
      const old = saved.get(key);
      if (!old) added += 1;
      // Words that staff changed stay. The rest follow the app.
      const live = words(old?.published);
      const before = words(old?.original);
      const untouched = live.ar === before.ar && live.en === before.en;
      const published = {
        ...live,
        ...Object.fromEntries(
          Object.entries(original).filter(([code]) =>
            code === "ar" || code === "en"
              ? untouched
              : (live[code] ?? "") === (before[code] ?? ""),
          ),
        ),
      };
      return {
        updateOne: {
          filter: { _id: key },
          update: {
            $set: {
              section,
              name,
              place,
              sortOrder,
              original,
              published,
            },
          },
          upsert: true,
        },
      };
    }),
  );
  res.json({ added, updated: texts.length - added });
};
