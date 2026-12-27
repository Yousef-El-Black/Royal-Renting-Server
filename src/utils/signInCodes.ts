import { randomInt } from "crypto";
import SignInCodesModel from "../models/signInCodes.model";
import { hashCode, safeEqual } from "./crypto";
import { HttpError } from "./httpError";

// 10 minutes comes from "App settings", 45 seconds from the "Verify code" screen.
export const CODE_TTL_SECONDS = 10 * 60;
export const RESEND_AFTER_SECONDS = 45;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_DAY = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const isDuplicateKey = (err: unknown) =>
  (err as { code?: number } | null)?.code === 11000;

export const issueCode = async (key: string, digits: number) => {
  const now = new Date();
  const code = randomInt(10 ** digits).toString().padStart(digits, "0");

  await SignInCodesModel.updateOne(
    { key, windowStartedAt: { $lte: new Date(now.getTime() - DAY_MS) } },
    { $set: { windowStartedAt: now, sentCount: 0 } },
  );

  try {
    // When a limit is hit the filter matches nothing, so the upsert tries to
    // insert a second document for the key and the unique index rejects it.
    await SignInCodesModel.updateOne(
      {
        key,
        lastSentAt: {
          $lte: new Date(now.getTime() - RESEND_AFTER_SECONDS * 1000),
        },
        sentCount: { $lt: MAX_CODES_PER_DAY },
      },
      {
        $set: {
          codeHash: hashCode(key, code),
          expiresAt: new Date(now.getTime() + CODE_TTL_SECONDS * 1000),
          attempts: 0,
          lastSentAt: now,
        },
        $inc: { sentCount: 1 },
        $setOnInsert: { windowStartedAt: now },
      },
      { upsert: true },
    );
  } catch (err) {
    if (!isDuplicateKey(err)) throw err;
    const existing = await SignInCodesModel.findOne({ key });
    const retryAt =
      existing && existing.sentCount >= MAX_CODES_PER_DAY
        ? existing.windowStartedAt.getTime() + DAY_MS
        : (existing?.lastSentAt ?? now).getTime() + RESEND_AFTER_SECONDS * 1000;
    throw new HttpError(429, "Please wait before requesting another code", {
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((retryAt - now.getTime()) / 1000),
      ),
    });
  }
  return code;
};

// Lets the person retry at once when the email could not be sent.
export const releaseCode = (key: string) =>
  SignInCodesModel.updateOne(
    { key },
    { $set: { lastSentAt: new Date(0), expiresAt: new Date(0) } },
  );

export const verifyCode = async (key: string, code: string) => {
  // Count the attempt before comparing, so parallel guesses can't exceed the limit.
  const record = await SignInCodesModel.findOneAndUpdate(
    {
      key,
      expiresAt: { $gt: new Date() },
      attempts: { $lt: MAX_ATTEMPTS },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" },
  );
  if (!record) {
    throw new HttpError(400, "Code expired. Please request a new one");
  }
  if (!safeEqual(record.codeHash, hashCode(key, code))) {
    throw new HttpError(400, "Incorrect code", {
      attemptsLeft: MAX_ATTEMPTS - record.attempts,
    });
  }
  // A code works once, even when two requests arrive together.
  const used = await SignInCodesModel.updateOne(
    { key, codeHash: record.codeHash, expiresAt: record.expiresAt },
    { $set: { expiresAt: new Date(0) } },
  );
  if (used.modifiedCount !== 1) {
    throw new HttpError(400, "Code expired. Please request a new one");
  }
};
