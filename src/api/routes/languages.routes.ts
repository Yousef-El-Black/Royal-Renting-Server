import { IRouter, Router } from "express";
import { getLanguagesController } from "../../controllers/languages.controller";

const languagesRouter: IRouter = Router();

languagesRouter.get("/", getLanguagesController);

export default languagesRouter;
