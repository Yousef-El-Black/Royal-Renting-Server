import { Router, IRouter } from "express";
import preferencesRouter from "./routes/preferences.routes";

const mainRouter: IRouter = Router();

mainRouter.use("/preferences", preferencesRouter);

export default mainRouter;
