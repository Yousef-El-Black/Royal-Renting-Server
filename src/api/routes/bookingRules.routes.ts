import { Router, IRouter } from "express";
import {
  getRulesController,
  updateRulesController,
} from "../../controllers/bookingRules.controller";
import { requireStaff } from "../../middleware/auth";

const bookingRulesRouter: IRouter = Router();

bookingRulesRouter.get("/", getRulesController);

bookingRulesRouter.put(
  "/",
  requireStaff("settings:manage"),
  updateRulesController,
);

export default bookingRulesRouter;
