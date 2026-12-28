import { Router, IRouter } from "express";
import {
  getMyProfileController,
  updateMyProfileController,
} from "../../controllers/guests.controller";
import { requireGuest } from "../../middleware/auth";

const guestsRouter: IRouter = Router();

guestsRouter.get("/me", requireGuest, getMyProfileController);

guestsRouter.patch("/me", requireGuest, updateMyProfileController);

export default guestsRouter;
