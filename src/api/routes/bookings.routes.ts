import { Router, IRouter } from "express";
import {
  cancelMyBookingController,
  createBookingController,
  getCancellationController,
  getGuideController,
  getMyBookingController,
  getMyBookingsController,
  previewChangeController,
  requestChangeController,
  updateMyGuestsController,
} from "../../controllers/bookings.controller";
import {
  approveChangeController,
  cancelBookingController,
  changeBookingController,
  confirmChangePaymentController,
  confirmPaymentController,
  createStaffBookingController,
  declineChangeController,
  getBookingController,
  getBookingsController,
  getChangesController,
  sendGuideController,
  setDoorCodeController,
} from "../../controllers/manageBookings.controller";
import { createReviewController } from "../../controllers/reviews.controller";
import { requireGuest, requireStaff } from "../../middleware/auth";
import { notInMaintenance } from "../../middleware/maintenance";
import { upload } from "../../middleware/upload";

const bookingsRouter: IRouter = Router();

const canManage = requireStaff("bookings:manage");
// Accountants need to see the bookings whose refunds they approve.
const canView = requireStaff("bookings:manage", "refunds:approve");

// Dashboard

bookingsRouter.get("/manage", canView, getBookingsController);

bookingsRouter.post("/manage", canManage, createStaffBookingController);

bookingsRouter.get("/manage/changes", canView, getChangesController);

bookingsRouter.post(
  "/manage/changes/:id/approve",
  canView,
  approveChangeController,
);

bookingsRouter.post(
  "/manage/changes/:id/decline",
  canView,
  declineChangeController,
);

bookingsRouter.post(
  "/manage/changes/:id/confirm-payment",
  canManage,
  confirmChangePaymentController,
);

bookingsRouter.get("/manage/:id", canView, getBookingController);

bookingsRouter.post(
  "/manage/:id/confirm-payment",
  canManage,
  confirmPaymentController,
);

bookingsRouter.post("/manage/:id/cancel", canView, cancelBookingController);

bookingsRouter.post("/manage/:id/changes", canManage, changeBookingController);

bookingsRouter.post("/manage/:id/send-guide", canManage, sendGuideController);

bookingsRouter.put(
  "/manage/:id/door-code",
  requireStaff("doorCodes:create"),
  setDoorCodeController,
);

// App

bookingsRouter.use(requireGuest);

bookingsRouter.post("/", notInMaintenance, createBookingController);

bookingsRouter.get("/", getMyBookingsController);

bookingsRouter.get("/:id", getMyBookingController);

bookingsRouter.get("/:id/guide", getGuideController);

bookingsRouter.get("/:id/cancellation", getCancellationController);

bookingsRouter.post("/:id/cancel", cancelMyBookingController);

bookingsRouter.post("/:id/changes/preview", previewChangeController);

bookingsRouter.post("/:id/changes", notInMaintenance, requestChangeController);

bookingsRouter.patch("/:id/guests", updateMyGuestsController);

bookingsRouter.post(
  "/:id/review",
  upload.array("photos", 5),
  createReviewController,
);

export default bookingsRouter;
