import { IRouter, Router } from "express";
import { getHealthController } from "../../controllers/health.controller";

const healthRouter: IRouter = Router();

healthRouter.get("/", getHealthController);

export default healthRouter;
