import { Router, IRouter } from "express";
import {
  acceptIdController,
  declineIdController,
  getIdDocumentsController,
  getIdPhotoController,
} from "../../controllers/idDocuments.controller";
import { requireStaff } from "../../middleware/auth";

const idDocumentsRouter: IRouter = Router();

idDocumentsRouter.use(requireStaff("ids:review"));

idDocumentsRouter.get("/", getIdDocumentsController);

idDocumentsRouter.get("/:id/photos/:side", getIdPhotoController);

idDocumentsRouter.post("/:id/accept", acceptIdController);

idDocumentsRouter.post("/:id/decline", declineIdController);

export default idDocumentsRouter;
