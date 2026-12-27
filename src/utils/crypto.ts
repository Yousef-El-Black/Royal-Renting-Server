import { createHash, createHmac, randomBytes, timingSafeEqual } from "crypto";
import { config } from "../config";

export const randomToken = () => randomBytes(32).toString("base64url");

// For long random tokens, which can't be guessed from their hash.
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

// Short codes need a secret in the hash, or a leaked database reveals them.
export const hashCode = (key: string, code: string) =>
  createHmac("sha256", config.jwtSecret).update(`${key}:${code}`).digest("hex");

export const safeEqual = (a: string, b: string) => {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};
