import { Request, Response } from "express";
import { offeredLanguages } from "../utils/languages";
import { describeLanguage } from "../utils/locale";

// Get Languages Controller (for the app's language picker)
export const getLanguagesController = async (_req: Request, res: Response) => {
  res.json((await offeredLanguages()).map(describeLanguage));
};
