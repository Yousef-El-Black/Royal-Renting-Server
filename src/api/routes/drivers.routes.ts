import { Router, IRouter } from "express";
import {
  createDriverController,
  deleteDriverController,
  getDriversController,
  updateDriverController,
} from "../../controllers/drivers.controller";
import { requireStaff } from "../../middleware/auth";

const driversRouter: IRouter = Router();

driversRouter.use(requireStaff("listings:edit", "bookings:manage"));

driversRouter.get("/", getDriversController);

driversRouter.post("/", createDriverController);

driversRouter.put("/:id", updateDriverController);

driversRouter.delete("/:id", deleteDriverController);

export default driversRouter;
