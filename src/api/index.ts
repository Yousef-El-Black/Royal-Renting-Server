import { Router, IRouter } from "express";
import preferencesRouter from "./routes/preferences.routes";
import apartmentsRouter from "./routes/apartments.routes";

const mainRouter: IRouter = Router();

mainRouter.use("/preferences", preferencesRouter);

mainRouter.use("/apartments", apartmentsRouter);

export default mainRouter;
