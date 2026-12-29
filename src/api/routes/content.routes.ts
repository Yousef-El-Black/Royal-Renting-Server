import { Router, IRouter } from "express";
import {
  getAppTextsController,
  importAppTextsController,
  manageAppTextsController,
  publishAppTextsController,
  restoreAppTextsController,
  updateAppTextController,
} from "../../controllers/appTexts.controller";
import {
  deleteDraftController,
  getAppContentController,
  getContentController,
  getOriginalContentController,
  getRuleValuesController,
  publishContentController,
  saveContentController,
} from "../../controllers/content.controller";
import { requireStaff } from "../../middleware/auth";

const contentRouter: IRouter = Router();

const canEdit = requireStaff("content:edit");
// The page itself decides which of the two it needs.
const canEditPage = requireStaff("content:edit", "settings:manage");

// App

contentRouter.get("/", getAppContentController);

contentRouter.get("/texts", getAppTextsController);

// Dashboard

contentRouter.get("/texts/manage", canEdit, manageAppTextsController);

contentRouter.post("/texts/publish", canEdit, publishAppTextsController);

contentRouter.post("/texts/restore", canEdit, restoreAppTextsController);

contentRouter.post(
  "/texts/import",
  requireStaff("settings:manage"),
  importAppTextsController,
);

contentRouter.patch("/texts/manage/:key", canEdit, updateAppTextController);

contentRouter.get("/rule-values", canEdit, getRuleValuesController);

contentRouter.get("/manage/:key", canEditPage, getContentController);

contentRouter.get(
  "/manage/:key/original",
  canEditPage,
  getOriginalContentController,
);

contentRouter.put("/manage/:key", canEditPage, saveContentController);

contentRouter.post(
  "/manage/:key/publish",
  canEditPage,
  publishContentController,
);

contentRouter.delete("/manage/:key/draft", canEditPage, deleteDraftController);

export default contentRouter;
