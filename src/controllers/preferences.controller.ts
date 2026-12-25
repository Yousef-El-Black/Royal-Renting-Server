import { Request, Response } from "express";
import PreferencesModel from "../models/preferences.model";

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
    const preferences = await PreferencesModel.findOne();
    if (!preferences) {
      return res.status(404).json({ message: "Preferences not found" });
    }
    res.status(200).json(preferences.onboarding);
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

// Delete an Onboarding Preferences Controller
export const deleteOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { id } = req.params;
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
