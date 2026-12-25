import { Router, IRouter } from "express";
import {
  createOnboardingPreferencesController,
  deleteOnboardingPreferencesController,
  getOnboardingPreferencesController,
  getOnboardingPreferencesByLangController,
} from "../../controllers/preferences.controller";

const preferencesRouter: IRouter = Router();

preferencesRouter.post("/onboarding", createOnboardingPreferencesController);

preferencesRouter.get("/onboarding", getOnboardingPreferencesController);

preferencesRouter.get(
  "/onboarding/:lang",
  getOnboardingPreferencesByLangController,
);

preferencesRouter.delete(
  "/onboarding/:id",
  deleteOnboardingPreferencesController,
);

export default preferencesRouter;
