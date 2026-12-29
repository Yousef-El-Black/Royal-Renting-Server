import { RequestHandler } from "express";
import { getContent } from "../utils/content";
import { HttpError } from "../utils/httpError";
import { pickText, requestLanguage } from "../utils/locale";

// "Maintenance mode" stops new bookings and changes from the app.
export const notInMaintenance: RequestHandler = async (req, _res, next) => {
  const { maintenance } = await getContent("settings");
  if (maintenance.on) {
    throw new HttpError(
      503,
      pickText(maintenance.message, requestLanguage(req)),
      {
        maintenance: true,
      },
    );
  }
  next();
};
