import { RequestHandler } from "express";
import { isOffered } from "../utils/languages";
import { headerLanguage } from "../utils/locale";

// Decides the language of the answer from X-Locale. A language that isn't on in
// the settings gets English.
export const readLanguage: RequestHandler = async (req, _res, next) => {
  const language = headerLanguage(req);
  req.language = (await isOffered(language)) ? language : "en";
  next();
};
