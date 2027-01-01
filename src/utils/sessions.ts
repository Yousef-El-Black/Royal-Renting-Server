import jwt from "jsonwebtoken";
import { gt } from "drizzle-orm";
import { config } from "../config";
import { change, create, findOne, remove } from "../db/queries";
import SessionsTable from "../models/sessions.model";
import { hashToken, randomToken } from "./crypto";
import { HttpError } from "./httpError";

export type AccountType = "guest" | "staff";

const ACCESS_TTL_SECONDS = 15 * 60;
const DAY_SECONDS = 24 * 60 * 60;
export const LONG_SESSION_SECONDS = 30 * DAY_SECONDS;
export const SHORT_SESSION_SECONDS = DAY_SECONDS / 2;

const signAccessToken = (
  type: AccountType,
  accountId: string,
  sessionId: string,
) =>
  jwt.sign({ use: "access", type, sid: sessionId }, config.jwtSecret, {
    subject: accountId,
    expiresIn: ACCESS_TTL_SECONDS,
  });

export const readToken = (token: string, use: string) => {
  try {
    const payload = jwt.verify(token, config.jwtSecret, {
      algorithms: ["HS256"],
    });
    if (typeof payload === "object" && payload.use === use) return payload;
  } catch {
    // Reported below, the same way for every invalid token.
  }
  throw new HttpError(401, "Please sign in again");
};

const expiry = (ttlSeconds: number) => new Date(Date.now() + ttlSeconds * 1000);

export const startSession = async (
  type: AccountType,
  accountId: string,
  ttlSeconds: number,
) => {
  const refreshToken = randomToken();
  const session = await create(SessionsTable, {
    accountType: type,
    accountId,
    tokenHash: hashToken(refreshToken),
    ttlSeconds,
    expiresAt: expiry(ttlSeconds),
  });
  return {
    accessToken: signAccessToken(type, accountId, session._id),
    refreshToken,
    expiresInSeconds: ACCESS_TTL_SECONDS,
  };
};

export const refreshSession = async (oldToken: string) => {
  const oldHash = hashToken(oldToken);
  const current = await findOne(SessionsTable, [
    { tokenHash: oldHash },
    gt(SessionsTable.expiresAt, new Date()),
  ]);
  const refreshToken = randomToken();
  const session =
    current &&
    (await change(
      SessionsTable,
      { _id: current._id, tokenHash: oldHash },
      {
        tokenHash: hashToken(refreshToken),
        previousTokenHash: oldHash,
        expiresAt: expiry(current.ttlSeconds),
      },
    ));
  if (!session) {
    // A replaced token used again may be a stolen copy, so end that session.
    await remove(SessionsTable, { previousTokenHash: oldHash });
    throw new HttpError(401, "Please sign in again");
  }
  return {
    accessToken: signAccessToken(
      session.accountType,
      session.accountId,
      session._id,
    ),
    refreshToken,
    expiresInSeconds: ACCESS_TTL_SECONDS,
  };
};

export const endSession = (refreshToken: string) =>
  remove(SessionsTable, { tokenHash: hashToken(refreshToken) });

export const endAllSessions = (accountId: string) =>
  remove(SessionsTable, { accountId });

const CHALLENGE_TTL_SECONDS = 10 * 60;

// Proves the password step was passed when the staff member sends the code.
export const signChallenge = (staffId: string, remember: boolean) =>
  jwt.sign({ use: "staff-challenge", remember }, config.jwtSecret, {
    subject: staffId,
    expiresIn: CHALLENGE_TTL_SECONDS,
  });
