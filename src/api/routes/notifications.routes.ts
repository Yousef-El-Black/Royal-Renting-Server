import { Router, IRouter } from "express";
import {
  cancelCampaignController,
  countAudienceController,
  createCampaignController,
  getCampaignsController,
} from "../../controllers/campaigns.controller";
import {
  getMessagesController,
  resetMessageController,
  testMessageController,
  updateMessageController,
} from "../../controllers/messages.controller";
import {
  getMyNotificationsController,
  readNotificationsController,
} from "../../controllers/notifications.controller";
import { requireGuest, requireStaff } from "../../middleware/auth";

const notificationsRouter: IRouter = Router();

// App

notificationsRouter.get("/", requireGuest, getMyNotificationsController);

notificationsRouter.post("/read", requireGuest, readNotificationsController);

// Dashboard

notificationsRouter.use(requireStaff("content:edit"));

notificationsRouter.get("/messages", getMessagesController);

notificationsRouter.patch("/messages/:key", updateMessageController);

notificationsRouter.delete("/messages/:key", resetMessageController);

notificationsRouter.post("/messages/:key/test", testMessageController);

notificationsRouter.get("/audience", countAudienceController);

notificationsRouter.get("/campaigns", getCampaignsController);

notificationsRouter.post("/campaigns", createCampaignController);

notificationsRouter.delete("/campaigns/:id", cancelCampaignController);

export default notificationsRouter;
