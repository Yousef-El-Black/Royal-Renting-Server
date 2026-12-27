import { Router, IRouter } from "express";
import {
  createOnboardingPreferencesController,
  deleteOnboardingPreferencesController,
  getOnboardingPreferencesController,
  getOnboardingPreferencesByLangController,
  updateOnboardingPreferencesController,
} from "../../controllers/preferences.controller";
import { requireStaff } from "../../middleware/auth";

const preferencesRouter: IRouter = Router();

const canEdit = requireStaff("content:edit");

preferencesRouter.post(
  "/onboarding",
  canEdit,
  createOnboardingPreferencesController,
);

preferencesRouter.get("/onboarding", getOnboardingPreferencesController);

preferencesRouter.get(
  "/onboarding/:lang",
  getOnboardingPreferencesByLangController,
);

preferencesRouter.put(
  "/onboarding/:id",
  canEdit,
  updateOnboardingPreferencesController,
);

preferencesRouter.delete(
  "/onboarding/:id",
  canEdit,
  deleteOnboardingPreferencesController,
);

export default preferencesRouter;
