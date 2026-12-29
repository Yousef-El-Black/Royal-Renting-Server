import { Router, IRouter } from "express";
import {
  addFavoriteController,
  getFavoritesController,
  removeFavoriteController,
} from "../../controllers/favorites.controller";
import { requireGuest } from "../../middleware/auth";

const favoritesRouter: IRouter = Router();

favoritesRouter.use(requireGuest);

favoritesRouter.get("/", getFavoritesController);

favoritesRouter.put("/:apartmentId", addFavoriteController);

favoritesRouter.delete("/:apartmentId", removeFavoriteController);

export default favoritesRouter;
