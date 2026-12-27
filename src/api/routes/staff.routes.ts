import { Router, IRouter } from "express";
import {
  createRoleController,
  deleteRoleController,
  getMyStaffAccountController,
  getRolesController,
  getStaffController,
  inviteStaffController,
  resendInviteController,
  updateRoleController,
  updateStaffController,
} from "../../controllers/staff.controller";
import { requireStaff } from "../../middleware/auth";

const staffRouter: IRouter = Router();

staffRouter.get("/me", requireStaff(), getMyStaffAccountController);

staffRouter.use(requireStaff("settings:manage"));

staffRouter.get("/", getStaffController);

staffRouter.get("/roles", getRolesController);

staffRouter.post("/roles", createRoleController);

staffRouter.patch("/roles/:id", updateRoleController);

staffRouter.delete("/roles/:id", deleteRoleController);

staffRouter.post("/", inviteStaffController);

staffRouter.post("/:id/invite", resendInviteController);

staffRouter.patch("/:id", updateStaffController);

export default staffRouter;
