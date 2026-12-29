import { Router, IRouter } from "express";
import {
  acceptPoliciesController,
  deleteMyAccountController,
  getMyProfileController,
  updateMyPhotoController,
  updateMyProfileController,
} from "../../controllers/guests.controller";
import {
  getMyIdController,
  uploadMyIdController,
} from "../../controllers/idDocuments.controller";
import {
  deleteGuestController,
  getGuestController,
  getGuestsController,
  updateGuestController,
} from "../../controllers/manageGuests.controller";
import { requireGuest, requireStaff } from "../../middleware/auth";
import { upload } from "../../middleware/upload";

const guestsRouter: IRouter = Router();

// App

guestsRouter.get("/me", requireGuest, getMyProfileController);

guestsRouter.patch("/me", requireGuest, updateMyProfileController);

guestsRouter.delete("/me", requireGuest, deleteMyAccountController);

guestsRouter.post("/me/accept-policies", requireGuest, acceptPoliciesController);

guestsRouter.put(
  "/me/photo",
  requireGuest,
  upload.single("image"),
  updateMyPhotoController,
);

guestsRouter.get("/me/id", requireGuest, getMyIdController);

guestsRouter.post(
  "/me/id",
  requireGuest,
  upload.fields([
    { name: "front", maxCount: 1 },
    { name: "back", maxCount: 1 },
  ]),
  uploadMyIdController,
);

// Dashboard

const canManage = requireStaff("bookings:manage");

guestsRouter.get("/manage", canManage, getGuestsController);

guestsRouter.get("/manage/:id", canManage, getGuestController);

guestsRouter.patch("/manage/:id", canManage, updateGuestController);

guestsRouter.delete(
  "/manage/:id",
  requireStaff("settings:manage"),
  deleteGuestController,
);

export default guestsRouter;
