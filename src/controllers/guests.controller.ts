import { Request, Response } from "express";
import { z } from "zod";
import { change, create, findById } from "../db/queries";
import AccountDeletionsTable from "../models/accountDeletions.model";
import ContentTable from "../models/content.model";
import GuestsTable from "../models/guests.model";
import { deleteGuest } from "../utils/guestAccounts";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages, saveImage } from "../utils/images";
import { toGuestResponse } from "./auth.controller";
import { isOffered } from "../utils/languages";
import { languageCode } from "../utils/locale";

export const profileBody = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?[\d\s-]{7,20})?$/, "Enter a valid phone number"),
    nationality: z.string().trim().max(60),
    language: languageCode,
    offersOptIn: z.boolean(),
    notifications: z
      .object({
        bookingUpdates: z.boolean(),
        checkInReminder: z.boolean(),
        checkInGuide: z.boolean(),
        email: z.boolean(),
      })
      .partial(),
  })
  .partial();

// Get My Profile Controller
export const getMyProfileController = async (req: Request, res: Response) => {
  res.json(toGuestResponse(req.guest!));
};

// Update My Profile Controller
export const updateMyProfileController = async (
  req: Request,
  res: Response,
) => {
  const guest = req.guest!;
  const { notifications, ...profile } = profileBody.parse(req.body);
  if (profile.language && !(await isOffered(profile.language))) {
    throw new HttpError(400, "The app isn't available in this language");
  }
  const updated = await change(GuestsTable, { _id: guest._id }, (current) => ({
    ...profile,
    // One switch at a time, without resetting the others.
    notifications: { ...current.notifications, ...notifications },
  }));
  res.json(toGuestResponse(updated!));
};

// Update My Photo Controller
export const updateMyPhotoController = async (req: Request, res: Response) => {
  if (!req.file)
    throw new HttpError(400, 'Send one photo in the "image" field');
  const guest = req.guest!;
  const oldPhoto = guest.photoId;
  const updated = await change(
    GuestsTable,
    { _id: guest._id },
    { photoId: await saveImage(req.file.buffer) },
  );
  if (oldPhoto) await deleteUnusedImages([oldPhoto]);
  res.json(toGuestResponse(updated!));
};

export const acceptPoliciesBody = z.object({
  version: z.number().int().min(1),
});

// Accept Policies Controller
export const acceptPoliciesController = async (req: Request, res: Response) => {
  // The version the guest has read, from the app's content.
  const { version } = acceptPoliciesBody.parse(req.body);
  const latest = (await findById(ContentTable, "policies"))?.version ?? 1;
  if (version !== latest) {
    throw new HttpError(
      409,
      "The policies have changed. Please read them again",
    );
  }
  const guest = await change(
    GuestsTable,
    { _id: req.guest!._id },
    { policiesVersion: version, policiesAcceptedAt: new Date() },
  );
  res.json(toGuestResponse(guest!));
};

export const deleteMyAccountBody = z.object({
  reason: z.enum(["not_using", "another_account", "other"]).optional(),
});

// Delete My Account Controller
export const deleteMyAccountController = async (
  req: Request,
  res: Response,
) => {
  const { reason } = deleteMyAccountBody.parse(req.body ?? {});
  await deleteGuest(req.guest!);
  // Counted without the person: nothing here says whose account it was.
  if (reason) await create(AccountDeletionsTable, { reason });
  res.json({ message: "Your account has been deleted" });
};
