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

const apartmentsRouter: IRouter = Router();

apartmentsRouter.post("/", createApartmentController);

apartmentsRouter.get("/", getAllApartmentsController);

apartmentsRouter.get("/page", getApartmentsByPageController);

apartmentsRouter.get("/filter", getApartmentByFilterController);

apartmentsRouter.get("/:id", getApartmentByIdController);

apartmentsRouter.delete("/:id", deleteApartmentController);

apartmentsRouter.put("/:id", updateApartmentController);

export default apartmentsRouter;
