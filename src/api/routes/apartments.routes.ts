import { Router, IRouter } from "express";
import {
  getAllApartmentsController,
  getApartmentByIdController,
  getAvailabilityController,
  deleteApartmentController,
  createApartmentController,
  getApartmentsByPageController,
  manageApartmentController,
  manageApartmentsController,
  orderApartmentsController,
  quoteApartmentController,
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

export default apartmentsRouter;
