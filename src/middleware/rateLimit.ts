import { rateLimit } from "express-rate-limit";

// Per IP address. The limits on codes per email are in utils/signInCodes.ts.
export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 50,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { message: "Too many attempts. Please try again later" },
});
