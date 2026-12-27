import { Router, IRouter } from "express";
import {
  getMyStaffAccountController,
  getRolesController,
  getStaffController,
  inviteStaffController,
  resendInviteController,
  updateStaffController,
} from "../../controllers/staff.controller";
import { requireStaff } from "../../middleware/auth";

const staffRouter: IRouter = Router();

staffRouter.get("/me", requireStaff(), getMyStaffAccountController);

staffRouter.use(requireStaff("settings:manage"));

staffRouter.get("/", getStaffController);

staffRouter.get("/roles", getRolesController);

staffRouter.post("/", inviteStaffController);

staffRouter.post("/:id/invite", resendInviteController);

staffRouter.patch("/:id", updateStaffController);

export default staffRouter;
