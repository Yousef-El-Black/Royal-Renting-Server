import { Router, IRouter } from "express";
import {
  cancelMyCarBookingController,
  createCarBookingController,
  getCarCancellationController,
  getMyCarBookingController,
  getMyCarBookingsController,
} from "../../controllers/carBookings.controller";
import {
  assignDriverController,
  cancelCarBookingController,
  confirmCarPaymentController,
  createStaffCarBookingController,
  declineCarCancellationController,
  getBookingDriversController,
  getCarBookingController,
  getCarBookingsController,
  sendDriverDetailsController,
} from "../../controllers/manageCarBookings.controller";
import { requireGuest, requireStaff } from "../../middleware/auth";
import { notInMaintenance } from "../../middleware/maintenance";

const carBookingsRouter: IRouter = Router();

const canManage = requireStaff("bookings:manage");
// Accountants need to see the bookings whose refunds they approve.
const canView = requireStaff("bookings:manage", "refunds:approve");

// Dashboard

carBookingsRouter.get("/manage", canView, getCarBookingsController);

carBookingsRouter.post("/manage", canManage, createStaffCarBookingController);

carBookingsRouter.get("/manage/:id", canView, getCarBookingController);

carBookingsRouter.post(
  "/manage/:id/confirm-payment",
  canManage,
  confirmCarPaymentController,
);

carBookingsRouter.get(
  "/manage/:id/drivers",
  canManage,
  getBookingDriversController,
);

carBookingsRouter.put("/manage/:id/driver", canManage, assignDriverController);

carBookingsRouter.post(
  "/manage/:id/send-driver",
  canManage,
  sendDriverDetailsController,
);

carBookingsRouter.post(
  "/manage/:id/cancel",
  canView,
  cancelCarBookingController,
);

carBookingsRouter.post(
  "/manage/:id/decline-cancellation",
  canView,
  declineCarCancellationController,
);

// App

carBookingsRouter.use(requireGuest);

carBookingsRouter.post("/", notInMaintenance, createCarBookingController);

carBookingsRouter.get("/", getMyCarBookingsController);

carBookingsRouter.get("/:id", getMyCarBookingController);

carBookingsRouter.get("/:id/cancellation", getCarCancellationController);

carBookingsRouter.post("/:id/cancel", cancelMyCarBookingController);

export default carBookingsRouter;
