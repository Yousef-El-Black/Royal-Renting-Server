import { IRouter, Router } from "express";
import swaggerUi from "swagger-ui-express";
import { buildOpenApi } from "../../docs/openapi";

const docsRouter: IRouter = Router();
const document = buildOpenApi();

// For Postman, or to generate a client for the app.
docsRouter.get("/openapi.json", (_req, res) => {
  res.json(document);
});

docsRouter.use(
  "/",
  swaggerUi.serve,
  swaggerUi.setup(document, {
    customSiteTitle: "Royal Rent API",
    swaggerOptions: {
      docExpansion: "none",
      filter: true,
      persistAuthorization: true,
    },
  }),
);

export default docsRouter;
