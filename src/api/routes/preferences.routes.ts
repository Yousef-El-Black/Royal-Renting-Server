import { Router, IRouter } from "express";
import {
  createOnboardingPreferencesController,
  deleteOnboardingPreferencesController,
  getOnboardingPreferencesController,
} from "../../controllers/preferences.controller";

const preferencesRouter: IRouter = Router();

preferencesRouter.post("/onboarding", createOnboardingPreferencesController);

preferencesRouter.get("/onboarding", getOnboardingPreferencesController);

preferencesRouter.delete(
  "/onboarding/:id",
  deleteOnboardingPreferencesController,
);

export default preferencesRouter;
