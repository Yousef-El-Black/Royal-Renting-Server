import { Request, Response } from "express";
import { z } from "zod";
import PreferencesModel from "../models/preferences.model";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";

type OnboardingItem = { lang: string; visible?: boolean; sortOrder?: number };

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

// Create an Onboarding Preferences Controller
export const createOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  try {
    const lang = req.get("X-Locale");
    const { image, title, desc } = req.body;
    if (typeof lang !== "string" || !lang.trim()) {
      return res.status(400).json({ message: "lang is required" });
    }

    const onboardingItem = { lang: lang.trim(), image, title, desc };
    const existingPreference = await PreferencesModel.findOne();
    if (existingPreference) {
      (
        existingPreference.onboarding as {
          lang: string;
          image: typeof image;
          title: typeof title;
          desc: typeof desc;
        }[]
      ).push(onboardingItem);
      await existingPreference.save();
      return res.status(200).json(existingPreference);
    }
    const newPreference = new PreferencesModel({
      onboarding: [onboardingItem],
    });

    await newPreference.save();
    res.status(201).json(newPreference);
  } catch (err) {
    console.error("Failed to create onboarding item:", err);
    res.status(500).json({ message: "Failed to create onboarding item" });
  }
};

// Get Onboarding Preferences Controller
export const getOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { lang } = req.query;
    const preferences = await PreferencesModel.findOne();
    if (!preferences) {
      return res.status(404).json({ message: "Preferences not found" });
    }
    if (typeof lang !== "string") {
      return res.status(200).json(preferences.onboarding);
    }
    // With a language: the screens the app shows, in order.
    res
      .status(200)
      .json(
        (preferences.onboarding as OnboardingItem[])
          .filter((item) => item.lang === lang && item.visible !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0)),
      );
  } catch (err) {
    res.status(500).json(err);
  }
};

// Get Onboarding Preferences Controller by Lang
export const getOnboardingPreferencesByLangController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { lang } = req.params;
    const preferences = await PreferencesModel.findOne();
    if (!preferences) {
      return res.status(404).json({ message: "Preferences not found" });
    }
    const onboardingItem = (preferences.onboarding as { lang: string }[]).find(
      (item) => item.lang === lang,
    );
    if (!onboardingItem) {
      return res.status(404).json({ message: "Onboarding item not found" });
    }
    res.status(200).json(onboardingItem);
  } catch (err) {
    res.status(500).json(err);
  }
};

// Update an Onboarding Preferences Controller
export const updateOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  const id = findId(req);
  const changes = Object.entries(updateOnboardingBody.parse(req.body)).map(
    ([field, value]) => [`onboarding.$.${field}`, value],
  );
  const preferences = await PreferencesModel.findOneAndUpdate(
    { "onboarding._id": id },
    { $set: Object.fromEntries(changes) },
    { returnDocument: "after" },
  );
  if (!preferences) throw new HttpError(404, "Onboarding item not found");
  res.json(
    (preferences.onboarding as { _id: unknown }[]).find(
      (item) => String(item._id) === String(id),
    ),
  );
};

// Delete an Onboarding Preferences Controller
export const deleteOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  const id = findId(req);
  try {
    const updatedPreference = await PreferencesModel.findOneAndUpdate(
      { "onboarding._id": id },
      { $pull: { onboarding: { _id: id } } },
      { new: true },
    );

    if (!updatedPreference) {
      return res.status(404).json({ message: "Onboarding item not found" });
    }

    res.status(200).json({ message: "Onboarding item deleted successfully" });
  } catch (err) {
    res.status(500).json(err);
  }
};
