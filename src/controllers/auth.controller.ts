import bcrypt from "bcrypt";
import { gt } from "drizzle-orm";
import { Request, Response } from "express";
import { z } from "zod";
import { change, findOne, upsert } from "../db/queries";
import GuestsTable, { Guest } from "../models/guests.model";
import StaffTable, { Staff } from "../models/staff.model";
import { hashToken } from "../utils/crypto";
import { sendPasswordReset, sendSignInCode } from "../utils/email";
import { HttpError } from "../utils/httpError";
import { Language, requestLanguage } from "../utils/locale";
import { findRole } from "../utils/roles";
import {
  LONG_SESSION_SECONDS,
  SHORT_SESSION_SECONDS,
  endAllSessions,
  endSession,
  readToken,
  refreshSession,
  signChallenge,
  startSession,
} from "../utils/sessions";
import {
  CODE_TTL_SECONDS,
  RESEND_AFTER_SECONDS,
  issueCode,
  releaseCode,
  verifyCode,
} from "../utils/signInCodes";
import {
  RESET_TTL_SECONDS,
  createPasswordToken,
} from "../utils/staffPasswords";

const GUEST_CODE_DIGITS = 4;
const STAFF_CODE_DIGITS = 6;

const email = z.string().trim().toLowerCase().pipe(z.email());
const code = (digits: number) =>
  z.string().regex(new RegExp(`^\\d{${digits}}$`), `Enter ${digits} digits`);
// bcrypt ignores everything after 72 bytes.
const newPassword = z
  .string()
  .min(10, "Use at least 10 characters")
  .refine((value) => Buffer.byteLength(value) <= 72, "Password is too long");
export const refreshBody = z.object({ refreshToken: z.string().min(1) });

export const toGuestResponse = (guest: Guest) => ({
  id: guest._id,
  email: guest.email,
  fullName: guest.fullName,
  phone: guest.phone,
  nationality: guest.nationality,
  language: guest.language,
  offersOptIn: guest.offersOptIn,
  notifications: guest.notifications,
  photoId: guest.photoId ?? null,
  // 0 means the guest hasn't accepted any version yet.
  policiesVersion: guest.policiesVersion,
  // The app shows "One last step" until the guest has a name.
  profileComplete: Boolean(guest.fullName),
});

export const toStaffResponse = async (staff: Staff) => {
  const role = await findRole(staff.role);
  return {
    id: staff._id,
    name: staff.name,
    email: staff.email,
    role: staff.role,
    // Only for added roles. The dashboard translates the original ones.
    roleName: role?.name ?? null,
    permissions: role?.permissions ?? [],
    status: staff.status,
    lastSignInAt: staff.lastSignInAt ?? null,
  };
};

const sendCode = async (
  key: string,
  to: string,
  digits: number,
  language: Language,
) => {
  const newCode = await issueCode(key, digits);
  try {
    await sendSignInCode(to, newCode, language);
  } catch (err) {
    await releaseCode(key);
    throw err;
  }
  return {
    message: "Code sent",
    expiresInSeconds: CODE_TTL_SECONDS,
    resendAfterSeconds: RESEND_AFTER_SECONDS,
  };
};

export const requestGuestCodeBody = z.object({ email });

// Guest: Send Code to Email Controller
export const requestGuestCodeController = async (
  req: Request,
  res: Response,
) => {
  const body = requestGuestCodeBody.parse(req.body);
  res.json(
    await sendCode(
      `guest:${body.email}`,
      body.email,
      GUEST_CODE_DIGITS,
      requestLanguage(req),
    ),
  );
};

export const verifyGuestCodeBody = z.object({
  email,
  code: code(GUEST_CODE_DIGITS),
});

// Guest: Verify Code Controller (creates the account on the first sign-in)
export const verifyGuestCodeController = async (
  req: Request,
  res: Response,
) => {
  const body = verifyGuestCodeBody.parse(req.body);
  await verifyCode(`guest:${body.email}`, body.code);
  const seen = { lastSeenAt: new Date() };
  await upsert(
    GuestsTable,
    { email: body.email, language: requestLanguage(req), ...seen },
    seen,
  );
  const guest = await findOne(GuestsTable, { email: body.email });
  if (!guest) throw new HttpError(401, "Please sign in again");
  if (guest.status === "blocked") {
    throw new HttpError(403, "This account is blocked");
  }
  const tokens = await startSession("guest", guest._id, LONG_SESSION_SECONDS);
  res.json({ ...tokens, guest: toGuestResponse(guest) });
};

// Compared against when the email is unknown, so both cases take the same time.
const unusedHash = bcrypt.hash("no account uses this password", 12);

export const staffLoginBody = z.object({
  email,
  password: z.string().min(1),
  remember: z.boolean().default(false),
});

// Staff: Password Controller (first step, then a code is emailed)
export const staffLoginController = async (req: Request, res: Response) => {
  const body = staffLoginBody.parse(req.body);
  const staff = await findOne(StaffTable, { email: body.email });
  const matches = await bcrypt.compare(
    body.password,
    staff?.passwordHash || (await unusedHash),
  );
  if (!staff?.passwordHash || !matches || staff.status !== "active") {
    throw new HttpError(401, "Incorrect email or password");
  }
  const sent = await sendCode(
    `staff:${staff._id}`,
    staff.email,
    STAFF_CODE_DIGITS,
    requestLanguage(req),
  );
  res.json({
    ...sent,
    challengeToken: signChallenge(staff._id, body.remember),
  });
};

export const verifyStaffCodeBody = z.object({
  challengeToken: z.string().min(1),
  code: code(STAFF_CODE_DIGITS),
});

// Staff: Verify Code Controller (second step)
export const verifyStaffCodeController = async (
  req: Request,
  res: Response,
) => {
  const body = verifyStaffCodeBody.parse(req.body);
  const challenge = readToken(body.challengeToken, "staff-challenge");
  await verifyCode(`staff:${challenge.sub}`, body.code);
  const staff = await change(
    StaffTable,
    { _id: String(challenge.sub), status: "active" },
    { lastSignInAt: new Date() },
  );
  if (!staff) throw new HttpError(401, "Please sign in again");
  const tokens = await startSession(
    "staff",
    staff._id,
    challenge.remember ? LONG_SESSION_SECONDS : SHORT_SESSION_SECONDS,
  );
  res.json({ ...tokens, staff: await toStaffResponse(staff) });
};

export const forgotPasswordBody = z.object({ email });

// Staff: Forgot Password Controller
export const forgotPasswordController = async (req: Request, res: Response) => {
  const body = forgotPasswordBody.parse(req.body);
  // Answer first and the same way every time, so nobody can test which emails exist.
  res.json({
    message: "If this email belongs to a member, a reset link was sent",
  });
  try {
    const staff = await findOne(StaffTable, {
      email: body.email,
      status: "active",
    });
    if (!staff) return;
    const token = await createPasswordToken(staff, RESET_TTL_SECONDS);
    await sendPasswordReset(staff.email, staff.name, token);
  } catch (err) {
    console.error("Failed to send password reset:", err);
  }
};

export const setPasswordBody = z.object({
  token: z.string().min(1),
  password: newPassword,
});

// Staff: Set Password Controller (accepts an invitation or resets a password)
export const setPasswordController = async (req: Request, res: Response) => {
  const body = setPasswordBody.parse(req.body);
  const staff = await change(
    StaffTable,
    [
      {
        passwordTokenHash: hashToken(body.token),
        status: ["invited", "active"],
      },
      gt(StaffTable.passwordTokenExpiresAt, new Date()),
    ],
    {
      passwordHash: await bcrypt.hash(body.password, 12),
      status: "active",
      passwordTokenHash: null,
      passwordTokenExpiresAt: null,
    },
  );
  if (!staff) {
    throw new HttpError(400, "This link has expired. Please ask for a new one");
  }
  await endAllSessions(staff._id);
  res.json({ message: "Password saved. You can sign in now" });
};

// Refresh Session Controller
export const refreshController = async (req: Request, res: Response) => {
  const { refreshToken } = refreshBody.parse(req.body);
  res.json(await refreshSession(refreshToken));
};

// Logout Controller
export const logoutController = async (req: Request, res: Response) => {
  const { refreshToken } = refreshBody.parse(req.body);
  await endSession(refreshToken);
  res.json({ message: "Signed out" });
};
