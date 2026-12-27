import { Request } from "express";

export type Language = "ar" | "en";

export const requestLanguage = (req: Request): Language =>
  req.get("X-Locale")?.trim().toLowerCase().startsWith("ar") ? "ar" : "en";
