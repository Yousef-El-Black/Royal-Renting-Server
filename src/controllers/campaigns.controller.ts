import { Request, Response } from "express";
import { z } from "zod";
import CampaignsModel, { AUDIENCES, Campaign } from "../models/campaigns.model";
import GuestsModel from "../models/guests.model";
import { OPENS } from "../models/notifications.model";
import { audienceFilter } from "../utils/dueNotifications";
import { HttpError } from "../utils/httpError";
import { checkOpens } from "../utils/notifications";
import { objectId } from "../utils/objectId";

const PAGE_SIZE = 20;
const words = (max: number) =>
  z
    .object({
      ar: z.string().trim().max(max).default(""),
      en: z.string().trim().max(max).default(""),
    })
    .refine(({ ar, en }) => ar || en, "Write it in at least one language");

const body = z
  .object({
    title: words(150),
    body: words(500),
    audience: z.enum(AUDIENCES),
    guestIds: z.array(objectId).max(5000).default([]),
    opens: z
      .object({ screen: z.enum(OPENS), id: z.string().max(100).optional() })
      .default({ screen: "home" }),
    // Leave it out to send now.
    sendAt: z.iso
      .datetime({ offset: true })
      .transform((value) => new Date(value))
      .optional(),
  })
  .refine(
    ({ title, body: text }) =>
      Boolean(title.ar) === Boolean(text.ar) &&
      Boolean(title.en) === Boolean(text.en),
    { path: ["body"], message: "Each language needs a title and a message" },
  )
  .refine(({ audience, guestIds }) => audience !== "selected" || guestIds.length, {
    path: ["guestIds"],
    message: "Choose at least one guest",
  });

// Count Audience Controller (the number of guests a message would reach)
export const countAudienceController = async (req: Request, res: Response) => {
  const { audience, language } = z
    .object({
      audience: z.enum(["offers", "upcoming"]),
      language: z.enum(["ar", "en", "both"]).default("both"),
    })
    .parse(req.query);
  const title = {
    ar: language === "en" ? "" : "x",
    en: language === "ar" ? "" : "x",
  };
  const filter = await audienceFilter({
    audience,
    title,
    guestIds: [] as unknown as Campaign["guestIds"],
  });
  res.json({ guests: await GuestsModel.countDocuments(filter) });
};

// Schedule Campaign Controller
export const createCampaignController = async (req: Request, res: Response) => {
  const input = body.parse(req.body);
  if (input.sendAt && input.sendAt.getTime() < Date.now() - 60_000) {
    throw new HttpError(400, "Choose a time in the future");
  }
  if (!(await checkOpens(input.opens))) {
    throw new HttpError(400, "Choose an apartment to open");
  }
  const campaign = await CampaignsModel.create({
    ...input,
    guestIds: input.audience === "selected" ? input.guestIds : [],
    sendAt: input.sendAt ?? new Date(),
    createdBy: req.staff!.name,
  });
  res.status(201).json(campaign);
};

// Get Campaigns Controller (history, and what is still scheduled)
export const getCampaignsController = async (req: Request, res: Response) => {
  const { page } = z
    .object({ page: z.coerce.number().int().min(1).default(1) })
    .parse(req.query);
  const [total, campaigns] = await Promise.all([
    CampaignsModel.countDocuments(),
    CampaignsModel.find()
      .select("-guestIds")
      .sort({ sendAt: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
  ]);
  res.json({ total, page, pages: Math.ceil(total / PAGE_SIZE), campaigns });
};

// Cancel Campaign Controller
export const cancelCampaignController = async (req: Request, res: Response) => {
  const id = objectId.safeParse(req.params.id);
  const campaign = id.success
    ? await CampaignsModel.findOneAndUpdate(
        { _id: id.data, status: "scheduled" },
        { $set: { status: "cancelled" } },
        { returnDocument: "after" },
      )
    : null;
  if (!campaign) throw new HttpError(409, "This notification was already sent");
  res.json(campaign);
};
