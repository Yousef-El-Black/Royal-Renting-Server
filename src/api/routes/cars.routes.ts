import { Router, IRouter } from "express";
import {
  createCarBlockController,
  createCarController,
  deleteCarBlockController,
  deleteCarController,
  getCarAvailabilityController,
  getCarBlocksController,
  getCarController,
  getCarsController,
  manageCarsController,
  quoteCarController,
  updateCarController,
} from "../../controllers/cars.controller";
import { requireStaff } from "../../middleware/auth";

const carsRouter: IRouter = Router();

const canEdit = requireStaff("listings:edit");
// Whoever runs the bookings also needs the fleet and its blocked dates.
const canPlan = requireStaff("listings:edit", "bookings:manage");

carsRouter.get("/", getCarsController);

carsRouter.get("/manage", canPlan, manageCarsController);

carsRouter.post("/", canEdit, createCarController);

carsRouter.get("/:id", getCarController);

carsRouter.get("/:id/availability", getCarAvailabilityController);

carsRouter.get("/:id/quote", quoteCarController);

carsRouter.put("/:id", canEdit, updateCarController);

carsRouter.delete("/:id", canEdit, deleteCarController);

carsRouter.get("/:id/blocks", canPlan, getCarBlocksController);

carsRouter.post("/:id/blocks", canPlan, createCarBlockController);

carsRouter.delete("/:id/blocks/:blockId", canPlan, deleteCarBlockController);

export default carsRouter;
