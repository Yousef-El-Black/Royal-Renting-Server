import { rateLimit } from "express-rate-limit";

// Per IP address. The limits on codes per email are in utils/signInCodes.ts.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again later" },
});

// Many phones can share one address, so this only stops a flood.
export const visitRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 1000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many requests. Please try again later" },
});
