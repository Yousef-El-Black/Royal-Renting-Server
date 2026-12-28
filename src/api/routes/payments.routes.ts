import { Router, IRouter } from "express";
import {
  getPaymentsController,
  markRefundedController,
} from "../../controllers/payments.controller";
import { getReceiptController } from "../../controllers/reports.controller";
import { requireStaff } from "../../middleware/auth";

const paymentsRouter: IRouter = Router();

const canView = requireStaff("payments:view");

paymentsRouter.get("/", canView, getPaymentsController);

paymentsRouter.get("/:number/receipt", canView, getReceiptController);

paymentsRouter.post(
  "/refunds/:id/sent",
  requireStaff("refunds:approve"),
  markRefundedController,
);

export default paymentsRouter;
