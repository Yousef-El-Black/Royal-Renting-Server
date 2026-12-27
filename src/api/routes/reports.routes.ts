import { Router, IRouter } from "express";
import {
  exportBookingsController,
  exportGuestsController,
  exportOccupancyController,
  exportPaymentsController,
  exportReportController,
  getOverviewController,
  getReportController,
  recordVisitController,
} from "../../controllers/reports.controller";
import { requireStaff } from "../../middleware/auth";
import { visitRateLimit } from "../../middleware/rateLimit";

const reportsRouter: IRouter = Router();

const canView = requireStaff("payments:view");
const canSeeBookings = requireStaff("bookings:manage", "payments:view");

// App

reportsRouter.post("/visits", visitRateLimit, recordVisitController);

// Dashboard

reportsRouter.get("/overview", requireStaff(), getOverviewController);

reportsRouter.get("/", canView, getReportController);

reportsRouter.get("/report.pdf", canView, exportReportController);

reportsRouter.get("/occupancy.pdf", canSeeBookings, exportOccupancyController);

reportsRouter.get("/bookings.xlsx", canSeeBookings, exportBookingsController);

reportsRouter.get("/payments.xlsx", canView, exportPaymentsController);

reportsRouter.get(
  "/guests.xlsx",
  requireStaff("bookings:manage"),
  exportGuestsController,
);

export default reportsRouter;
