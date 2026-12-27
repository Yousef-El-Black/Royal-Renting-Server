import { Router, IRouter } from "express";
import {
  forgotPasswordController,
  logoutController,
  refreshController,
  requestGuestCodeController,
  setPasswordController,
  staffLoginController,
  verifyGuestCodeController,
  verifyStaffCodeController,
} from "../../controllers/auth.controller";
import { authRateLimit } from "../../middleware/rateLimit";

const authRouter: IRouter = Router();

authRouter.post("/refresh", refreshController);

authRouter.post("/logout", logoutController);

authRouter.post("/guest/code", authRateLimit, requestGuestCodeController);

authRouter.post("/guest/verify", authRateLimit, verifyGuestCodeController);

authRouter.post("/staff/login", authRateLimit, staffLoginController);

authRouter.post("/staff/verify", authRateLimit, verifyStaffCodeController);

authRouter.post(
  "/staff/forgot-password",
  authRateLimit,
  forgotPasswordController,
);

authRouter.post("/staff/set-password", authRateLimit, setPasswordController);

export default authRouter;
