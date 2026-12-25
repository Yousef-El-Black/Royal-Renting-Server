import { Request, Response } from "express";
import PreferencesModel from "../models/preferences.model";

// Create an Onboarding Preferences Controller
export const createOnboardingPreferencesController = async (
  req: Request,
  res: Response,
) => {
  try {
    const { image, title, desc } = req.body;
    const existingPreference = await PreferencesModel.findOne();
    if (existingPreference) {
      (
        existingPreference.onboarding as {
          image: typeof image;
          title: typeof title;
          desc: typeof desc;
        }[]
      ).push({ image, title, desc });
      await existingPreference.save();
      return res.status(200).json(existingPreference);
    } else {
      const newPreference = new PreferencesModel({
        onboarding: [
          {
            image,
            title,
            desc,
          },
        ],
      });

      await newPreference.save();
      res.status(201).json(newPreference);
    }
  } catch (err) {
    res.status(500).json(err);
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
