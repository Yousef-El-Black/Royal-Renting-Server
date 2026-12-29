import { Request, Response } from "express";
import { QueryFilter } from "mongoose";
import { z } from "zod";
import { RULE_TOKENS, usedTokens } from "../config/ruleTokens";
import AppTextsModel, { AppText, TEXT_SECTIONS } from "../models/appTexts.model";
import { getRules } from "../models/bookingRules.model";
import { fillRules } from "../utils/content";
import { HttpError } from "../utils/httpError";
import { requestLanguage } from "../utils/locale";

const PAGE_SIZE = 20;
const escapeRegex = (text: string) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const word = z.string().trim().max(2000);

type Words = { ar: string; en: string };
const words = (value?: Partial<Words> | null): Words => ({
  ar: value?.ar ?? "",
  en: value?.en ?? "",
});
const same = (a: Words, b: Words) => a.ar === b.ar && a.en === b.en;

// Get App Texts Controller (every word, by its key)
export const getAppTextsController = async (req: Request, res: Response) => {
  const language = requestLanguage(req);
  const [texts, rules] = await Promise.all([
    AppTextsModel.find().lean(),
    getRules(),
  ]);
  const other = language === "ar" ? "en" : "ar";
  res.vary("X-Locale");
  res.json(
    Object.fromEntries(
      texts.map(({ _id, published }) => [
        _id,
        fillRules(
          published?.[language] || published?.[other] || "",
          rules,
          language,
        ),
      ]),
    ),
  );
};

const isLinked = (value: Words) =>
  usedTokens(value.ar + value.en).some((token) =>
    (RULE_TOKENS as readonly string[]).includes(token),
  );

const toView = (text: AppText) => {
  const current = words(text.draft ?? text.published);
  return {
    key: text._id,
    section: text.section,
    name: text.name,
    place: text.place,
    ...current,
    original: words(text.original),
    status: text.draft ? "edited" : isLinked(current) ? "linked" : "published",
  };
};

// Manage App Texts Controller
export const manageAppTextsController = async (req: Request, res: Response) => {
  const { tab, section, q, page } = z
    .object({
      tab: z.enum(["all", "untranslated", "edited"]).default("all"),
      section: z.enum(TEXT_SECTIONS).optional(),
      q: z.string().trim().max(100).optional(),
      page: z.coerce.number().int().min(1).default(1),
    })
    .parse(req.query);
  const search = q && { $regex: escapeRegex(q), $options: "i" };
  const empty = (field: string) => ({
    $or: [{ [`${field}.ar`]: "" }, { [`${field}.en`]: "" }],
  });
  const tabs: Record<typeof tab, QueryFilter<AppText>> = {
    all: {},
    untranslated: {
      $or: [{ draft: null, ...empty("published") }, empty("draft")],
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
              "published.ar",
              "published.en",
              "draft.ar",
              "draft.en",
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

// Update App Text Controller (saved as a draft until it's published)
export const updateAppTextController = async (req: Request, res: Response) => {
  const input = z.object({ ar: word, en: word }).partial().parse(req.body);
  const text = await AppTextsModel.findById(String(req.params.key));
  if (!text) throw new HttpError(404, "Text not found");
  const next = { ...words(text.draft ?? text.published), ...input };
  // The app fills its own variables, such as {name}, so none may get lost.
  const own = (value: string) =>
    [...new Set(usedTokens(value))]
      .filter((token) => !(RULE_TOKENS as readonly string[]).includes(token))
      .sort()
      .join(", ");
  for (const language of ["ar", "en"] as const) {
    // A text without a translation yet is compared with the other language.
    const { ar, en } = words(text.original);
    const original = own(language === "ar" ? ar || en : en || ar);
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

// Restore App Texts Controller (the original words, as drafts)
export const restoreAppTextsController = async (
  req: Request,
  res: Response,
) => {
  const { keys } = z
    .object({ keys: z.array(z.string()).min(1).max(2000) })
    .parse(req.body);
  const texts = await AppTextsModel.find({ _id: { $in: keys } });
  for (const text of texts) {
    const original = words(text.original);
    text.set(
      "draft",
      same(original, words(text.published)) ? undefined : original,
    );
    await text.save();
  }
  res.json(texts.map((text) => toView(text.toObject())));
};

// Import App Texts Controller (the list in the app's code)
export const importAppTextsController = async (req: Request, res: Response) => {
  const { texts } = z
    .object({
      texts: z
        .array(
          z.object({
            key: z.string().regex(/^[\w.-]{1,100}$/),
            section: z.enum(TEXT_SECTIONS),
            name: z.string().trim().min(1).max(100),
            place: z.string().trim().max(100).default(""),
            ar: word.default(""),
            en: word.default(""),
          }),
        )
        .min(1)
        .max(2000)
        .refine(
          (list) => new Set(list.map(({ key }) => key)).size === list.length,
          "The same key is there twice",
        ),
    })
    .parse(req.body);
  const saved = new Map(
    (await AppTextsModel.find().lean()).map((text) => [text._id, text]),
  );
  let added = 0;
  await AppTextsModel.bulkWrite(
    texts.map(({ key, section, name, place, ar, en }, sortOrder) => {
      const old = saved.get(key);
      if (!old) added += 1;
      // Words that staff changed stay. The rest follow the app.
      const untouched = !old || same(words(old.published), words(old.original));
      return {
        updateOne: {
          filter: { _id: key },
          update: {
            $set: {
              section,
              name,
              place,
              sortOrder,
              original: { ar, en },
              ...(untouched && { published: { ar, en } }),
            },
          },
          upsert: true,
        },
      };
    }),
  );
  res.json({ added, updated: texts.length - added });
};
