import {
  forgotPasswordBody,
  refreshBody,
  requestGuestCodeBody,
  setPasswordBody,
  staffLoginBody,
  verifyGuestCodeBody,
  verifyStaffCodeBody,
} from "../controllers/auth.controller";
import {
  acceptPoliciesBody,
  deleteMyAccountBody,
  profileBody,
} from "../controllers/guests.controller";
import {
  declineIdBody,
  decideBody,
  getIdDocumentsQuery,
  uploadMyIdBody,
} from "../controllers/idDocuments.controller";
import {
  deleteGuestBody,
  getGuestsQuery,
  updateGuestBody,
} from "../controllers/manageGuests.controller";
import {
  inviteBody,
  roleBody,
  updateStaffBody,
} from "../controllers/staff.controller";
import { Section } from "./types";

const TOKENS =
  "`accessToken` (15 minutes), `refreshToken` and `expiresInSeconds`";
const TOO_MANY = { 429: "Too many codes or attempts. Try again later" };
const settings: ["settings:manage"] = ["settings:manage"];
const bookings: ["bookings:manage"] = ["bookings:manage"];
const ids: ["ids:review"] = ["ids:review"];

export const accountSections: Section[] = [
  {
    name: "Signing in",
    description:
      "Guests sign in with a code sent to their email. Staff use a password, and then a code.",
    endpoints: [
      {
        method: "post",
        path: "/auth/guest/code",
        title: "Email a 4-digit code to a guest",
        access: "public",
        body: requestGuestCodeBody,
        example: { email: "guest@example.com" },
        returns: "`message`, `expiresInSeconds` and `resendAfterSeconds`",
        errors: {
          429: "Sent too soon or too many times. See `retryAfterSeconds`",
          502: "The email could not be sent",
        },
        localized: true,
      },
      {
        method: "post",
        path: "/auth/guest/verify",
        title: "Sign a guest in with the code",
        access: "public",
        description:
          "Creates the account on the first sign-in, in the language of `X-Locale`. When `guest.profileComplete` is false, ask for the name and phone and save them with `PATCH /api/guests/me`.",
        body: verifyGuestCodeBody,
        example: { email: "guest@example.com", code: "4719" },
        returns: `${TOKENS}, and \`guest\``,
        errors: {
          400: "Wrong or expired code. A wrong one includes `attemptsLeft`",
          403: "The account is blocked",
          ...TOO_MANY,
        },
      },
      {
        method: "post",
        path: "/auth/staff/login",
        title: "Check a staff password and email a 6-digit code",
        access: "public",
        body: staffLoginBody,
        fields: {
          remember: "Keeps the session for 30 days without use, not 12 hours",
        },
        example: {
          email: "staff@example.com",
          password: "a long password",
          remember: true,
        },
        returns:
          "`challengeToken`, to send with the code, and `expiresInSeconds` and `resendAfterSeconds`",
        errors: { 401: "Incorrect email or password", ...TOO_MANY },
        localized: true,
      },
      {
        method: "post",
        path: "/auth/staff/verify",
        title: "Finish staff sign-in with the code",
        access: "public",
        body: verifyStaffCodeBody,
        fields: { challengeToken: "From `/api/auth/staff/login`" },
        example: { challengeToken: "CHALLENGE_TOKEN", code: "471902" },
        returns: `${TOKENS}, and \`staff\` with its \`permissions\``,
        errors: { 401: "The challenge has expired", ...TOO_MANY },
      },
      {
        method: "post",
        path: "/auth/staff/forgot-password",
        title: "Email a password reset link",
        access: "public",
        body: forgotPasswordBody,
        example: { email: "staff@example.com" },
        returns: "The same `message` whether the email belongs to staff or not",
        errors: TOO_MANY,
      },
      {
        method: "post",
        path: "/auth/staff/set-password",
        title: "Accept an invitation or reset a password",
        access: "public",
        body: setPasswordBody,
        fields: {
          token: "The `token` in the link of the email",
          password: "At least 10 characters",
        },
        example: { token: "TOKEN_FROM_THE_LINK", password: "a long password" },
        returns: "`message`. Then sign in",
        errors: { 400: "The link has expired", ...TOO_MANY },
      },
      {
        method: "post",
        path: "/auth/refresh",
        title: "Get new tokens",
        access: "public",
        description:
          "Store both tokens from the answer, because each refresh token works once.",
        body: refreshBody,
        example: { refreshToken: "REFRESH_TOKEN" },
        returns: TOKENS,
        errors: { 401: "The session has ended. Sign in again" },
      },
      {
        method: "post",
        path: "/auth/logout",
        title: "End the session",
        access: "public",
        body: refreshBody,
        example: { refreshToken: "REFRESH_TOKEN" },
        returns: "`message`",
      },
    ],
  },
  {
    name: "Guest account",
    endpoints: [
      {
        method: "get",
        path: "/guests/me",
        title: "My profile",
        access: "guest",
        returns:
          "`id`, `email`, `fullName`, `phone`, `nationality`, `language`, `offersOptIn`, `notifications`, `photoId`, `policiesVersion` and `profileComplete`",
      },
      {
        method: "patch",
        path: "/guests/me",
        title: "Update my profile",
        access: "guest",
        description: "Send only the fields that change.",
        body: profileBody,
        fields: {
          language:
            "The language of notifications and emails. One of `GET /api/languages`",
          offersOptIn: "Accepts offers and news",
          notifications: "The switches of the app's notification settings",
        },
        example: {
          fullName: "Ahmed Hussein",
          phone: "+20 100 000 0000",
          nationality: "Egyptian",
          language: "ar",
          offersOptIn: true,
          notifications: { email: true },
        },
        returns: "The profile",
        errors: {
          400: "A field isn't valid, or the app isn't in this language",
        },
      },
      {
        method: "put",
        path: "/guests/me/photo",
        title: "Change my photo",
        access: "guest",
        files: { image: { description: "Up to 10 MB", required: true } },
        returns: "The profile, with the new `photoId`",
        errors: { 413: "The photo is larger than 10 MB" },
      },
      {
        method: "post",
        path: "/guests/me/accept-policies",
        title: "Accept the policies",
        access: "guest",
        body: acceptPoliciesBody,
        fields: { version: "`policies.version` from `GET /api/content`" },
        example: { version: 1 },
        returns: "The profile, with the new `policiesVersion`",
        errors: { 409: "The policies have changed since. Show them again" },
      },
      {
        method: "delete",
        path: "/guests/me",
        title: "Delete my account",
        access: "guest",
        body: deleteMyAccountBody,
        example: { reason: "not_using" },
        returns: "`message`",
        errors: { 409: "There are upcoming bookings. Cancel them first" },
      },
      {
        method: "get",
        path: "/guests/me/id",
        title: "Status of my ID",
        access: "guest",
        returns:
          "`status`: `not_uploaded`, `pending`, `accepted` or `declined` with a reason",
      },
      {
        method: "post",
        path: "/guests/me/id",
        title: "Upload my ID",
        access: "guest",
        body: uploadMyIdBody,
        example: { type: "national_id" },
        files: {
          front: {
            description: "The front, or the passport page",
            required: true,
          },
          back: { description: "The back. Required for a national ID" },
        },
        status: 201,
        returns: "The new status",
        errors: {
          409: "The ID is already verified",
          413: "A photo is larger than 10 MB",
          503: "`DATA_ENCRYPTION_KEY` isn't set on the server",
        },
      },
    ],
  },
  {
    name: "Guests in the dashboard",
    endpoints: [
      {
        method: "get",
        path: "/guests/manage",
        title: "List and search guests",
        access: bookings,
        query: getGuestsQuery,
        fields: { q: "Text to search for" },
        example: { tab: "all", q: "ahmed", page: 1 },
        returns: "`stats`, `total`, `page`, `pages` and `guests`",
      },
      {
        method: "get",
        path: "/guests/manage/:id",
        title: "One guest",
        access: bookings,
        returns: "The profile, with bookings and notes",
      },
      {
        method: "patch",
        path: "/guests/manage/:id",
        title: "Change a guest, or block them",
        access: bookings,
        description: "Send only the fields that change.",
        body: updateGuestBody,
        fields: { notes: "Only staff see them" },
        example: { notes: "Prefers a high floor", status: "active" },
        returns: "The guest",
      },
      {
        method: "delete",
        path: "/guests/manage/:id",
        title: "Delete a guest",
        access: settings,
        body: deleteGuestBody,
        fields: {
          confirmName: "The guest's full name, or their email without a name",
        },
        example: { confirmName: "Ahmed Hussein" },
        returns: "`message`",
        errors: {
          400: "The name doesn't match",
          409: "There are upcoming bookings",
        },
      },
      {
        method: "get",
        path: "/id-documents",
        title: "ID documents to review",
        access: ids,
        query: getIdDocumentsQuery,
        example: { tab: "pending", page: 1 },
        returns: "`pending`, `total`, `page`, `pages` and `documents`",
      },
      {
        method: "get",
        path: "/id-documents/:id/photos/:side",
        title: "A photo of an ID",
        access: ids,
        params: { side: "`front` or `back`" },
        returns: "The photo itself, as WebP",
      },
      {
        method: "post",
        path: "/id-documents/:id/accept",
        title: "Accept an ID",
        access: ids,
        body: decideBody,
        fields: {
          uploadedAt:
            "The document's own `uploadedAt`, which proves that you saw its latest photos",
        },
        example: { uploadedAt: "2026-12-24T10:00:00.000Z" },
        returns: "The document",
        errors: { 409: "The guest uploaded it again since. Open it again" },
      },
      {
        method: "post",
        path: "/id-documents/:id/decline",
        title: "Decline an ID",
        access: ids,
        body: declineIdBody.extend(decideBody.shape),
        fields: {
          uploadedAt:
            "The document's own `uploadedAt`, which proves that you saw its latest photos",
          reason: "The guest reads it",
        },
        example: {
          uploadedAt: "2026-12-24T10:00:00.000Z",
          reason: "The photo isn't clear",
        },
        returns: "The document",
        errors: { 409: "The guest uploaded it again since. Open it again" },
      },
    ],
  },
  {
    name: "Team and roles",
    endpoints: [
      {
        method: "get",
        path: "/staff/me",
        title: "My staff account",
        access: "staff",
        returns: "`id`, `name`, `email`, `role`, `permissions` and `status`",
      },
      {
        method: "get",
        path: "/staff",
        title: "List the team",
        access: settings,
        returns: "A list of members",
      },
      {
        method: "post",
        path: "/staff",
        title: "Invite a member",
        access: settings,
        description:
          "Emails them a link to choose a password, valid for 7 days.",
        body: inviteBody,
        fields: { role: "A `role` from `GET /api/staff/roles`" },
        example: {
          name: "Sara Ali",
          email: "sara@example.com",
          role: "bookings_manager",
        },
        status: 201,
        returns: "The member",
        errors: { 409: "The email already belongs to a member" },
      },
      {
        method: "post",
        path: "/staff/:id/invite",
        title: "Send the invitation again",
        access: settings,
        returns: "`message`",
        errors: { 409: "The member has already joined" },
      },
      {
        method: "patch",
        path: "/staff/:id",
        title: "Change a member",
        access: settings,
        description: "Send only the fields that change.",
        body: updateStaffBody,
        fields: { role: "A `role` from `GET /api/staff/roles`" },
        example: { role: "accountant", status: "active" },
        returns: "The member",
        errors: { 400: "You can't change your own role or status" },
      },
      {
        method: "get",
        path: "/staff/roles",
        title: "List the roles",
        access: settings,
        returns:
          "Each `role`, its `permissions`, and the `name` of those you added",
      },
      {
        method: "post",
        path: "/staff/roles",
        title: "Add a role",
        access: settings,
        body: roleBody,
        example: { name: "Reception", permissions: ["bookings:manage"] },
        status: 201,
        returns: "The role",
        errors: { 409: "There is already a role with this name" },
      },
      {
        method: "patch",
        path: "/staff/roles/:id",
        title: "Change an added role",
        access: settings,
        body: roleBody.partial(),
        example: { permissions: ["bookings:manage", "ids:review"] },
        returns: "The role",
        errors: { 409: "There is already a role with this name" },
      },
      {
        method: "delete",
        path: "/staff/roles/:id",
        title: "Delete an added role",
        access: settings,
        returns: "`message`",
        errors: { 409: "Some members still have it. See `members`" },
      },
    ],
  },
];
