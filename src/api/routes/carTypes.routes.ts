import { Router, IRouter } from "express";
import {
  createCarTypeController,
  deleteCarTypeController,
  getCarTypesController,
  manageCarTypesController,
  updateCarTypeController,
} from "../../controllers/carTypes.controller";
import { requireStaff } from "../../middleware/auth";

const carTypesRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");

carTypesRouter.get("/", getCarTypesController);

carTypesRouter.get("/manage", canEdit, manageCarTypesController);

carTypesRouter.post("/", canEdit, createCarTypeController);

carTypesRouter.put("/:id", canEdit, updateCarTypeController);

carTypesRouter.delete("/:id", canEdit, deleteCarTypeController);

export default carTypesRouter;
