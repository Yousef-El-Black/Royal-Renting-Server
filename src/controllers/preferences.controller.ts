import { Request, Response } from "express";
import { z } from "zod";
import {
  change,
  count,
  create,
  find,
  remove,
  withoutEmpty,
} from "../db/queries";
import OnboardingTable from "../models/preferences.model";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";

export const updateOnboardingBody = z
  .object({
    image: z.string().trim().max(2000),
    title: z.string().trim().max(200),
    desc: z.string().trim().max(1000),
    visible: z.boolean(),
    sortOrder: z.number().int().min(0),
  })
  .partial();

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Onboarding item not found");
  return id.data;
};

const notFound = () => new HttpError(404, "Onboarding item not found");

const findItems = async () =>
  (await find(OnboardingTable, {}, { orderBy: [OnboardingTable._id] })).map(
    withoutEmpty,
  );

// Create an Onboarding Preferences Controller
export const createOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  const lang = req.get("X-Locale")?.trim().slice(0, 20);
  if (!lang) throw new HttpError(400, "lang is required");
  const { image, title, desc } = updateOnboardingBody.parse(req.body ?? {});
  const isFirst = !(await count(OnboardingTable));
  await create(OnboardingTable, { lang, image, title, desc });
  res
    .status(isFirst ? 201 : 200)
    .json({ _id: "preferences", onboarding: await findItems() });
};

// Get Onboarding Preferences Controller
export const getOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  const { lang } = req.query;
  const items = await findItems();
  if (!items.length) throw new HttpError(404, "Preferences not found");
  res.json(
    typeof lang === "string"
      ? // With a language: the screens the app shows, in order.
        items
          .filter((item) => item.lang === lang && item.visible)
          .sort((a, b) => a.sortOrder - b.sortOrder)
      : items,
  );
};

// Get Onboarding Preferences Controller by Lang
export const getOnboardingPreferencesByLangController = async (
  req: Request,
  res: Response,
) => {
  const items = await findItems();
  if (!items.length) throw new HttpError(404, "Preferences not found");
  const item = items.find(({ lang }) => lang === req.params.lang);
  if (!item) throw notFound();
  res.json(item);
};

// Update an Onboarding Preferences Controller
export const updateOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  const _id = findId(req);
  const input = updateOnboardingBody.parse(req.body);
  const item = await change(OnboardingTable, { _id }, input);
  if (!item) throw notFound();
  res.json(withoutEmpty(item));
};

// Delete an Onboarding Preferences Controller
export const deleteOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  if (!(await remove(OnboardingTable, { _id: findId(req) }))) throw notFound();
  res.json({ message: "Onboarding item deleted successfully" });
};
