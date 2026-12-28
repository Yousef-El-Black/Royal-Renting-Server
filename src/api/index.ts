import { Router, IRouter } from "express";
import preferencesRouter from "./routes/preferences.routes";
import apartmentsRouter from "./routes/apartments.routes";
import amenitiesRouter from "./routes/amenities.routes";
import areasRouter from "./routes/areas.routes";
import authRouter from "./routes/auth.routes";
import guestsRouter from "./routes/guests.routes";
import imagesRouter from "./routes/images.routes";
import staffRouter from "./routes/staff.routes";

const mainRouter: IRouter = Router();

mainRouter.use("/auth", authRouter);

mainRouter.use("/guests", guestsRouter);

mainRouter.use("/staff", staffRouter);

mainRouter.use("/preferences", preferencesRouter);

mainRouter.use("/apartments", apartmentsRouter);

mainRouter.use("/areas", areasRouter);

mainRouter.use("/amenities", amenitiesRouter);

mainRouter.use("/images", imagesRouter);

export default mainRouter;
