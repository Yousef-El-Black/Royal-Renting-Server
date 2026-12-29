import { Request, Response } from "express";
import { Types } from "mongoose";
import {
  CONTENT,
  CONTENT_KEYS,
  ContentKey,
  ContentOf,
  WITHOUT_DRAFT,
} from "../config/content";
import { RULE_TOKENS } from "../config/ruleTokens";
import { can } from "../middleware/auth";
import { getRules } from "../models/bookingRules.model";
import ContentModel from "../models/content.model";
import PolicyVersionsModel from "../models/policyVersions.model";
import {
  checkImages,
  contentImages,
  originalContent,
  ruleText,
  toAppContent,
} from "../utils/content";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages } from "../utils/images";
import { requestLanguage } from "../utils/locale";
import { offeredLanguages } from "../utils/languages";

// Get App Content Controller (what the app loads when it opens)
export const getAppContentController = async (req: Request, res: Response) => {
  res.vary("X-Locale");
  res.json(await toAppContent(req, requestLanguage(req)));
};

const readKey = (req: Request): ContentKey => {
  const key = CONTENT_KEYS.find((item) => item === req.params.key);
  if (!key) throw new HttpError(404, "This page doesn't exist");
  const needed = key === "settings" ? "settings:manage" : "content:edit";
  if (!can(req, needed)) {
    throw new HttpError(403, "You don't have access to this");
  }
  return key;
};

const respond = async (key: ContentKey, res: Response) => {
  const saved = await ContentModel.findById(key).lean();
  const published = saved?.published ?? originalContent(key);
  res.json({
    key,
    // What the page edits: the draft, or the live version without one.
    content: saved?.draft ?? published,
    published,
    hasDraft: Boolean(saved?.draft),
    draftBy: saved?.draftBy ?? null,
    draftAt: saved?.draftAt ?? null,
    publishedBy: saved?.publishedBy ?? null,
    publishedAt: saved?.publishedAt ?? null,
    ...(key === "policies" && { version: saved?.version ?? 1 }),
    ...(key === "settings" && {
      connected: { paymob: false, google: false, apple: false },
    }),
  });
};

// Photos that were in the old content and are in no other place now.
const cleanUp = (...old: unknown[]) =>
  deleteUnusedImages(
    [...new Set(old.flatMap(contentImages))].map(
      (id) => new Types.ObjectId(id),
    ),
  );

type Policies = ContentOf<"policies">;
type PublishedPolicies = {
  askToAcceptAgain: boolean;
  items: (Policies["items"][number] & { updatedAt?: Date | null })[];
};

type Words = Record<string, string>;
const sameText = (a: Words, b: Words) =>
  Object.keys({ ...a, ...b }).every(
    (code) => (a[code] ?? "") === (b[code] ?? ""),
  );
// A translation into one more language isn't a change for those who accepted.
const sameForReaders = (old: Words, next: Words) =>
  Object.keys(old).every((code) => !old[code] || old[code] === next[code]);

const hasText = (words: Words) => Object.values(words).some(Boolean);

// Dates each policy by its last change, and says if any text changed.
const datePolicies = (next: Policies, live: PublishedPolicies, now: Date) => {
  let changed = false;
  const items = next.items.map((item) => {
    const old = live.items.find(({ key }) => key === item.key);
    const same =
      old && sameText(old.title, item.title) && sameText(old.body, item.body);
    if (
      !old ||
      !sameForReaders(old.title, item.title) ||
      !sameForReaders(old.body, item.body) ||
      // The first text of a policy that was empty.
      (!hasText(old.body) && hasText(item.body))
    ) {
      changed = true;
    }
    return { ...item, updatedAt: same ? (old.updatedAt ?? null) : now };
  });
  return { changed, policies: { ...next, items } };
};

const publish = async (
  key: ContentKey,
  content: unknown,
  staffName: string,
) => {
  const saved = await ContentModel.findById(key).lean();
  const now = new Date();
  let published = content;
  let newVersion = false;
  if (key === "policies") {
    const { changed, policies } = datePolicies(
      content as Policies,
      saved?.published ?? originalContent("policies"),
      now,
    );
    published = policies;
    newVersion = changed && policies.askToAcceptAgain;
  }
  const updated = await ContentModel.findByIdAndUpdate(
    key,
    {
      $set: {
        published,
        publishedBy: staffName,
        publishedAt: now,
        version: (saved?.version ?? 1) + (newVersion ? 1 : 0),
      },
      $unset: { draft: 1, draftBy: 1, draftAt: 1 },
    },
    { upsert: true, returnDocument: "after" },
  );
  if (key === "policies") {
    await PolicyVersionsModel.create({
      version: updated.version,
      policies: published,
      publishedAt: now,
      publishedBy: staffName,
    });
  }
  await cleanUp(saved?.published, saved?.draft);
};

// Get Content Controller
export const getContentController = async (req: Request, res: Response) => {
  await respond(readKey(req), res);
};

// Save Content Controller (a draft, or live at once on pages without drafts)
export const saveContentController = async (req: Request, res: Response) => {
  const key = readKey(req);
  const content = CONTENT[key].schema.parse(req.body);
  await checkImages(content);
  const staffName = req.staff!.name;
  if (WITHOUT_DRAFT.includes(key)) {
    await publish(key, content, staffName);
  } else {
    const old = await ContentModel.findByIdAndUpdate(
      key,
      { $set: { draft: content, draftBy: staffName, draftAt: new Date() } },
      { upsert: true, returnDocument: "before" },
    );
    await cleanUp(old?.draft);
  }
  await respond(key, res);
};

// Publish Content Controller
export const publishContentController = async (req: Request, res: Response) => {
  const key = readKey(req);
  const saved = await ContentModel.findById(key).lean();
  if (!saved?.draft) throw new HttpError(409, "There is nothing to publish");
  await publish(key, saved.draft, req.staff!.name);
  await respond(key, res);
};

// Delete Draft Controller
export const deleteDraftController = async (req: Request, res: Response) => {
  const key = readKey(req);
  const old = await ContentModel.findByIdAndUpdate(
    key,
    { $unset: { draft: 1, draftBy: 1, draftAt: 1 } },
    { returnDocument: "before" },
  );
  await cleanUp(old?.draft);
  await respond(key, res);
};

// Get Original Content Controller (for "Restore original")
export const getOriginalContentController = async (
  req: Request,
  res: Response,
) => {
  res.json(originalContent(readKey(req)));
};

// Get Rule Values Controller (what texts can use from "Times and rules")
export const getRuleValuesController = async (_req: Request, res: Response) => {
  const [rules, offered] = await Promise.all([getRules(), offeredLanguages()]);
  const languages = [...new Set(["ar", "en", ...offered])];
  res.json(
    RULE_TOKENS.map((token) => ({
      token,
      ...Object.fromEntries(
        languages.map((code) => [code, ruleText(token, rules, code)]),
      ),
    })),
  );
};
