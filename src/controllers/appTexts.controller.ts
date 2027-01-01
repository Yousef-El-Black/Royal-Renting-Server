import { Request, Response } from "express";
import { SQL, and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { MySqlColumn } from "drizzle-orm/mysql-core";
import { z } from "zod";
import {
  change,
  contains,
  count,
  countBy,
  find,
  findById,
  jsonContains,
  jsonText,
  pageOf,
  transaction,
  update,
  upsert,
} from "../db/queries";
import { RULE_TOKENS, usedTokens } from "../config/ruleTokens";
import AppTextsTable, {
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
  const [texts, rules] = await Promise.all([find(AppTextsTable), getRules()]);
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
  // Empty, or missing in at least one language.
  const incomplete = (column: MySqlColumn) =>
    or(
      ...languages.map(
        (code) => sql`coalesce(${jsonText(column, `$.${code}`)}, '') = ''`,
      ),
    );
  const isEdited = isNotNull(AppTextsTable.draft);
  const tabs: Record<typeof tab, SQL | undefined> = {
    all: undefined,
    untranslated: or(
      and(isNull(AppTextsTable.draft), incomplete(AppTextsTable.published)),
      and(isEdited, incomplete(AppTextsTable.draft)),
    ),
    edited: isEdited,
  };
  const paths = languages.map((code) => `$.${code}`);
  const filter = [
    tabs[tab],
    section && eq(AppTextsTable.section, section),
    q
      ? or(
          contains(sql`lower(${AppTextsTable._id})`, q.toLowerCase()),
          contains(AppTextsTable.name, q),
          jsonContains(AppTextsTable.published, paths, q),
          jsonContains(AppTextsTable.draft, paths, q),
        )
      : undefined,
  ];
  const [texts, total, counts, edited] = await Promise.all([
    find(AppTextsTable, filter, {
      orderBy: [AppTextsTable.sortOrder, AppTextsTable._id],
      ...pageOf(page, PAGE_SIZE),
    }),
    count(AppTextsTable, filter),
    countBy(AppTextsTable, AppTextsTable.section),
    count(AppTextsTable, isEdited),
  ]);
  res.json({
    sections: TEXT_SECTIONS.map((key) => ({
      key,
      count: counts.get(key) ?? 0,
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
  const text = await findById(AppTextsTable, String(req.params.key));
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
  const saved = await change(
    AppTextsTable,
    { _id: text._id },
    { draft: same(next, words(text.published)) ? null : next },
  );
  res.json(toView(saved!));
};

// Publish App Texts Controller (every edited text)
export const publishAppTextsController = async (
  _req: Request,
  res: Response,
) => {
  const published = await transaction(async (tx) => {
    const edited = isNotNull(AppTextsTable.draft);
    await update(
      AppTextsTable,
      edited,
      { published: sql`${AppTextsTable.draft}` },
      tx,
    );
    return update(AppTextsTable, edited, { draft: null }, tx);
  });
  res.json({ published });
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
  const texts = await find(AppTextsTable, { _id: keys });
  const restored: AppText[] = [];
  for (const text of texts) {
    // Translations that the app's own list doesn't have are kept.
    const original = {
      ...words(text.draft ?? text.published),
      ...words(text.original),
    };
    const draft = same(original, words(text.published)) ? null : original;
    restored.push((await change(AppTextsTable, { _id: text._id }, { draft }))!);
  }
  res.json(restored.map(toView));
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
    (await find(AppTextsTable)).map((text) => [text._id, text]),
  );
  let added = 0;
  const rows = texts.map(
    ({ key, section, name, place, ...original }, sortOrder) => {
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
      return { _id: key, section, name, place, sortOrder, original, published };
    },
  );
  await transaction(async (tx) => {
    for (const { _id, ...fields } of rows) {
      await upsert(AppTextsTable, { _id, ...fields }, fields, tx);
    }
  });
  res.json({ added, updated: texts.length - added });
};
