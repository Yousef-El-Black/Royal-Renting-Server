import { Router, IRouter } from "express";
import multer from "multer";
import {
  getImageController,
  uploadImageController,
} from "../../controllers/images.controller";
import { requireStaff } from "../../middleware/auth";

const imagesRouter: IRouter = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
});

imagesRouter.post(
  "/",
  requireStaff("content:edit"),
  upload.single("image"),
  uploadImageController,
);

imagesRouter.get("/:id", getImageController);

export default imagesRouter;
