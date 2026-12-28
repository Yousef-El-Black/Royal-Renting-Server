import { Router, IRouter } from "express";
import {
  getExceptionsController,
  getRuleChangesController,
  getRulesController,
  updateRulesController,
} from "../../controllers/bookingRules.controller";
import { requireStaff } from "../../middleware/auth";

const bookingRulesRouter: IRouter = Router();

bookingRulesRouter.get("/", getRulesController);

const canManage = requireStaff("settings:manage");

bookingRulesRouter.put("/", canManage, updateRulesController);

bookingRulesRouter.get("/changes", canManage, getRuleChangesController);

bookingRulesRouter.get("/exceptions", canManage, getExceptionsController);

export default bookingRulesRouter;
