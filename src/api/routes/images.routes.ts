import { Router, IRouter } from "express";
import {
  getImageController,
  uploadImageController,
} from "../../controllers/images.controller";
import { requireStaff } from "../../middleware/auth";
import { upload } from "../../middleware/upload";

const imagesRouter: IRouter = Router();

imagesRouter.post(
  "/",
  requireStaff("content:edit"),
  upload.single("image"),
  uploadImageController,
);

imagesRouter.get("/:id", getImageController);

export default imagesRouter;
