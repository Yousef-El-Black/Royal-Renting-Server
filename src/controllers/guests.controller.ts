import { Request, Response } from "express";
import { z } from "zod";
import { toGuestResponse } from "./auth.controller";

const profileBody = z
  .object({
    fullName: z.string().trim().min(2).max(100),
    phone: z
      .string()
      .trim()
      .regex(/^(\+?[\d\s-]{7,20})?$/, "Enter a valid phone number"),
    nationality: z.string().trim().max(60),
    language: z.enum(["ar", "en"]),
    offersOptIn: z.boolean(),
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
  guest.set(profileBody.parse(req.body));
  await guest.save();
  res.json(toGuestResponse(guest));
};
