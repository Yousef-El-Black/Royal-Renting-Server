import { Router, IRouter } from "express";
import {
  manageReviewsController,
  updateReviewController,
} from "../../controllers/reviews.controller";
import { requireStaff } from "../../middleware/auth";

const reviewsRouter: IRouter = Router();

reviewsRouter.use(requireStaff("content:edit"));

reviewsRouter.get("/manage", manageReviewsController);

reviewsRouter.patch("/manage/:id", updateReviewController);

export default reviewsRouter;
