import { gt, lt } from "drizzle-orm";
import { randomInt } from "crypto";
import { change, lockOne, transaction, update, upsert } from "../db/queries";
import SignInCodesTable from "../models/signInCodes.model";
import { hashCode, safeEqual } from "./crypto";
import { HttpError } from "./httpError";

// Both come from the "Times and rules" page of the app dashboard.
export const CODE_TTL_SECONDS = 10 * 60;
export const RESEND_AFTER_SECONDS = 60;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_DAY = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

export const issueCode = async (key: string, digits: number) => {
  const now = new Date();
  const code = randomInt(10 ** digits)
    .toString()
    .padStart(digits, "0");

  await transaction(async (tx) => {
    const unused = {
      codeHash: "",
      expiresAt: new Date(0),
      lastSentAt: new Date(0),
      windowStartedAt: now,
    };
    await upsert(SignInCodesTable, { _id: key, ...unused }, {}, tx);
    // Requests for the same person wait here, so together they can't send more.
    const saved = (await lockOne(tx, SignInCodesTable, { _id: key }))!;
    const newDay = now.getTime() - saved.windowStartedAt.getTime() >= DAY_MS;
    const windowStartedAt = newDay ? now : saved.windowStartedAt;
    const sentCount = newDay ? 0 : saved.sentCount;
    const retryAt =
      sentCount >= MAX_CODES_PER_DAY
        ? windowStartedAt.getTime() + DAY_MS
        : saved.lastSentAt.getTime() + RESEND_AFTER_SECONDS * 1000;
    if (retryAt > now.getTime()) {
      throw new HttpError(429, "Please wait before requesting another code", {
        retryAfterSeconds: Math.ceil((retryAt - now.getTime()) / 1000),
      });
    }
    await update(
      SignInCodesTable,
      { _id: key },
      {
        codeHash: hashCode(key, code),
        expiresAt: new Date(now.getTime() + CODE_TTL_SECONDS * 1000),
        attempts: 0,
        lastSentAt: now,
        sentCount: sentCount + 1,
        windowStartedAt,
      },
      tx,
    );
  });
  return code;
};

// Lets the person retry at once when the email could not be sent.
export const releaseCode = (key: string) =>
  update(
    SignInCodesTable,
    { _id: key },
    { lastSentAt: new Date(0), expiresAt: new Date(0) },
  );

export const verifyCode = async (key: string, code: string) => {
  // Count the attempt before comparing, so parallel guesses can't exceed the limit.
  const record = await change(
    SignInCodesTable,
    [
      { _id: key },
      gt(SignInCodesTable.expiresAt, new Date()),
      lt(SignInCodesTable.attempts, MAX_ATTEMPTS),
    ],
    ({ attempts }) => ({ attempts: attempts + 1 }),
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
  const used = await update(
    SignInCodesTable,
    { _id: key, codeHash: record.codeHash, expiresAt: record.expiresAt },
    { expiresAt: new Date(0) },
  );
  if (used !== 1) {
    throw new HttpError(400, "Code expired. Please request a new one");
  }
};
