import { Router, IRouter } from "express";
import {
  createAmenityController,
  deleteAmenityController,
  getAmenitiesController,
  manageAmenitiesController,
  updateAmenityController,
} from "../../controllers/amenities.controller";
import { requireStaff } from "../../middleware/auth";

const amenitiesRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");

amenitiesRouter.get("/", getAmenitiesController);

amenitiesRouter.get("/manage", canEdit, manageAmenitiesController);

amenitiesRouter.post("/", canEdit, createAmenityController);

amenitiesRouter.put("/:id", canEdit, updateAmenityController);

amenitiesRouter.delete("/:id", canEdit, deleteAmenityController);

export default amenitiesRouter;
