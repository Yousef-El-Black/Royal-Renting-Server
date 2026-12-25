import { Router, IRouter } from "express";
import {
  createOnboardingPreferencesController,
  deleteOnboardingPreferencesController,
} from "../../controllers/preferences.controller";

const preferencesRouter: IRouter = Router();

preferencesRouter.post("/onboarding", createOnboardingPreferencesController);

preferencesRouter.delete(
  "/onboarding/:id",
  deleteOnboardingPreferencesController,
);

export default preferencesRouter;
