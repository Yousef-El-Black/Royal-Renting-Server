import { Router, IRouter } from "express";
import preferencesRouter from "./routes/preferences.routes";
import apartmentsRouter from "./routes/apartments.routes";
import authRouter from "./routes/auth.routes";
import guestsRouter from "./routes/guests.routes";
import staffRouter from "./routes/staff.routes";

const mainRouter: IRouter = Router();

mainRouter.use("/auth", authRouter);

mainRouter.use("/guests", guestsRouter);

mainRouter.use("/staff", staffRouter);

mainRouter.use("/preferences", preferencesRouter);

mainRouter.use("/apartments", apartmentsRouter);

export default mainRouter;
