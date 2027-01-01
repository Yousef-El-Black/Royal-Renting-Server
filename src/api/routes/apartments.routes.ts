import { Router, IRouter } from "express";
import {
  getAllApartmentsController,
  getApartmentByIdController,
  getAvailabilityController,
  deleteApartmentController,
  discardApartmentDraftController,
  createApartmentController,
  getApartmentsByPageController,
  manageApartmentController,
  manageApartmentsController,
  orderApartmentsController,
  publishApartmentDraftController,
  quoteApartmentController,
  saveApartmentDraftController,
  searchApartmentsController,
  updateApartmentController,
} from "../../controllers/apartments.controller";
import { getApartmentReviewsController } from "../../controllers/reviews.controller";
import { requireStaff } from "../../middleware/auth";

const apartmentsRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");

apartmentsRouter.post("/", canEdit, createApartmentController);

apartmentsRouter.get("/", getAllApartmentsController);

apartmentsRouter.get("/page", getApartmentsByPageController);

apartmentsRouter.get("/filter", getAllApartmentsController);

apartmentsRouter.get("/search", searchApartmentsController);

apartmentsRouter.get("/manage", canEdit, manageApartmentsController);

apartmentsRouter.get("/manage/:id", canEdit, manageApartmentController);

apartmentsRouter.put("/order", canEdit, orderApartmentsController);

apartmentsRouter.get("/:id", getApartmentByIdController);

apartmentsRouter.get("/:id/quote", quoteApartmentController);

apartmentsRouter.get("/:id/availability", getAvailabilityController);

apartmentsRouter.get("/:id/reviews", getApartmentReviewsController);

apartmentsRouter.delete("/:id", canEdit, deleteApartmentController);

apartmentsRouter.put("/:id", canEdit, updateApartmentController);

apartmentsRouter.put("/:id/draft", canEdit, saveApartmentDraftController);

apartmentsRouter.post(
  "/:id/draft/publish",
  canEdit,
  publishApartmentDraftController,
);

apartmentsRouter.delete("/:id/draft", canEdit, discardApartmentDraftController);

export default apartmentsRouter;
