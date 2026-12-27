import { Router, IRouter } from "express";
import {
  getAllApartmentsController,
  getApartmentByIdController,
  getApartmentByFilterController,
  deleteApartmentController,
  createApartmentController,
  getApartmentsByPageController,
  updateApartmentController,
} from "../../controllers/apartments.controller";
import { requireStaff } from "../../middleware/auth";

const apartmentsRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");

apartmentsRouter.post("/", canEdit, createApartmentController);

apartmentsRouter.get("/", getAllApartmentsController);

apartmentsRouter.get("/page", getApartmentsByPageController);

apartmentsRouter.get("/filter", getApartmentByFilterController);

apartmentsRouter.get("/:id", getApartmentByIdController);

apartmentsRouter.delete("/:id", canEdit, deleteApartmentController);

apartmentsRouter.put("/:id", canEdit, updateApartmentController);

export default apartmentsRouter;
