import { Router, IRouter } from "express";
import notificationsRouter from "./routes/notifications.routes";
import preferencesRouter from "./routes/preferences.routes";
import apartmentsRouter from "./routes/apartments.routes";
import amenitiesRouter from "./routes/amenities.routes";
import areasRouter from "./routes/areas.routes";
import authRouter from "./routes/auth.routes";
import bookingRulesRouter from "./routes/bookingRules.routes";
import bookingsRouter from "./routes/bookings.routes";
import calendarRouter from "./routes/calendar.routes";
import carBookingsRouter from "./routes/carBookings.routes";
import carsRouter from "./routes/cars.routes";
import carTypesRouter from "./routes/carTypes.routes";
import contentRouter from "./routes/content.routes";
import driversRouter from "./routes/drivers.routes";
import favoritesRouter from "./routes/favorites.routes";
import guestsRouter from "./routes/guests.routes";
import idDocumentsRouter from "./routes/idDocuments.routes";
import imagesRouter from "./routes/images.routes";
import paymentsRouter from "./routes/payments.routes";
import reportsRouter from "./routes/reports.routes";
import reviewsRouter from "./routes/reviews.routes";
import staffRouter from "./routes/staff.routes";
import { readLanguage } from "../middleware/language";
import healthRouter from "./routes/health.routes";
import docsRouter from "./routes/docs.routes";
import languagesRouter from "./routes/languages.routes";

const mainRouter: IRouter = Router();

mainRouter.use("/docs", docsRouter);

mainRouter.use("/health", healthRouter);

mainRouter.use(readLanguage);

mainRouter.use("/languages", languagesRouter);

mainRouter.use("/auth", authRouter);

mainRouter.use("/guests", guestsRouter);

mainRouter.use("/staff", staffRouter);

mainRouter.use("/preferences", preferencesRouter);

mainRouter.use("/apartments", apartmentsRouter);

mainRouter.use("/areas", areasRouter);

mainRouter.use("/amenities", amenitiesRouter);

mainRouter.use("/images", imagesRouter);

mainRouter.use("/bookings", bookingsRouter);

mainRouter.use("/calendar", calendarRouter);

mainRouter.use("/booking-rules", bookingRulesRouter);

mainRouter.use("/cars", carsRouter);

mainRouter.use("/car-types", carTypesRouter);

mainRouter.use("/car-bookings", carBookingsRouter);

mainRouter.use("/drivers", driversRouter);

mainRouter.use("/favorites", favoritesRouter);

mainRouter.use("/reviews", reviewsRouter);

mainRouter.use("/id-documents", idDocumentsRouter);

mainRouter.use("/notifications", notificationsRouter);

mainRouter.use("/payments", paymentsRouter);

mainRouter.use("/reports", reportsRouter);

mainRouter.use("/content", contentRouter);

export default mainRouter;
