import { Router, IRouter } from "express";
import {
  createBlockController,
  deleteBlockController,
  getCalendarController,
} from "../../controllers/calendar.controller";
import { requireStaff } from "../../middleware/auth";

const calendarRouter: IRouter = Router();

calendarRouter.use(requireStaff("bookings:manage"));

calendarRouter.get("/", getCalendarController);

calendarRouter.post("/blocks", createBlockController);

calendarRouter.delete("/blocks/:id", deleteBlockController);

export default calendarRouter;
