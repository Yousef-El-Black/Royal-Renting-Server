import { Router, IRouter } from "express";
import {
  createAreaController,
  deleteAreaController,
  getAreasController,
  manageAreasController,
  updateAreaController,
} from "../../controllers/areas.controller";
import { requireStaff } from "../../middleware/auth";

const areasRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");

areasRouter.get("/", getAreasController);

areasRouter.get("/manage", canEdit, manageAreasController);

areasRouter.post("/", canEdit, createAreaController);

areasRouter.put("/:id", canEdit, updateAreaController);

areasRouter.delete("/:id", canEdit, deleteAreaController);

export default areasRouter;
