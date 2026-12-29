import { Request, Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import BookingsModel from "../models/bookings.model";
import GuestsModel from "../models/guests.model";
import IdDocumentsModel, {
  ID_TYPES,
  IdDocument,
} from "../models/idDocuments.model";
import { canEncrypt, decrypt, encrypt } from "../utils/encryption";
import { HttpError } from "../utils/httpError";
import { toWebp } from "../utils/images";
import { notifyId } from "../utils/notifications";
import { objectId } from "../utils/objectId";
import { todayInCairo } from "../utils/pricing";

const PAGE_SIZE = 20;

export const toIdStatus = (document: IdDocument | null) => ({
  status: document?.status ?? "not_uploaded",
  type: document?.type ?? null,
  uploadedAt: document?.uploadedAt ?? null,
  declineReason:
    document?.status === "declined" ? (document.declineReason ?? null) : null,
});

// Get My ID Status Controller
export const getMyIdController = async (req: Request, res: Response) => {
  res.json(
    toIdStatus(await IdDocumentsModel.findOne({ guestId: req.guest!._id })),
  );
};

export const uploadMyIdBody = z.object({ type: z.enum(ID_TYPES) });

// Upload My ID Controller
export const uploadMyIdController = async (req: Request, res: Response) => {
  const { type } = uploadMyIdBody.parse(req.body ?? {});
  const files = (req.files ?? {}) as Record<string, Express.Multer.File[]>;
  const [front] = files.front ?? [];
  const [back] = files.back ?? [];
  if (!front) throw new HttpError(400, 'Send the photo in the "front" field');
  if (type === "national_id" && !back) {
    throw new HttpError(400, 'Send the other side in the "back" field');
  }
  if (!canEncrypt()) {
    throw new HttpError(503, "ID documents aren't set up on the server yet");
  }
  const guestId = req.guest!._id;
  const seal = async (file: Express.Multer.File) =>
    encrypt(await toWebp(file.buffer), String(guestId));
  const photos = {
    front: await seal(front),
    ...(type === "national_id" && { back: await seal(back) }),
  };
  try {
    // Matches nothing when the document was accepted, so the unique guest
    // refuses a second one.
    const document = await IdDocumentsModel.findOneAndUpdate(
      { guestId, status: { $ne: "accepted" } },
      {
        $set: { type, ...photos, status: "pending", uploadedAt: new Date() },
        $unset: {
          declineReason: 1,
          decidedBy: 1,
          decidedAt: 1,
          ...(type === "passport" && { back: 1 }),
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    res.status(201).json(toIdStatus(document));
  } catch (err) {
    if ((err as { code?: number }).code !== 11000) throw err;
    throw new HttpError(409, "Your ID is already verified");
  }
};

const nextStay = async (guestId: Types.ObjectId) => {
  const booking = await BookingsModel.findOne({
    guestId,
    status: "confirmed",
    checkOut: { $gte: todayInCairo() },
  }).sort({ checkIn: 1 });
  return booking
    ? {
        bookingId: booking._id,
        number: booking.number,
        guestName: booking.guestName,
        checkIn: booking.checkIn,
        apartmentTitle: booking.apartmentTitle,
      }
    : null;
};

const toStaffDocument = async (document: IdDocument) => {
  const guest = await GuestsModel.findById(document.guestId);
  return {
    _id: document._id,
    guestId: document.guestId,
    guestName: guest?.fullName ?? "",
    type: document.type,
    status: document.status,
    sides: document.type === "national_id" ? ["front", "back"] : ["front"],
    declineReason: document.declineReason ?? null,
    uploadedAt: document.uploadedAt,
    decidedBy: document.decidedBy ?? null,
    decidedAt: document.decidedAt ?? null,
    nextStay: await nextStay(document.guestId),
  };
};

export const getIdDocumentsQuery = z.object({
  tab: z.enum(["pending", "accepted", "declined"]).default("pending"),
  page: z.coerce.number().int().min(1).default(1),
});

// Get ID Documents Controller
export const getIdDocumentsController = async (req: Request, res: Response) => {
  const { tab, page } = getIdDocumentsQuery.parse(req.query);
  const [pending, total, documents] = await Promise.all([
    IdDocumentsModel.countDocuments({ status: "pending" }),
    IdDocumentsModel.countDocuments({ status: tab }),
    IdDocumentsModel.find({ status: tab })
      // The one waiting longest comes first.
      .sort({ uploadedAt: tab === "pending" ? 1 : -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE),
  ]);
  res.json({
    pending,
    total,
    page,
    pages: Math.ceil(total / PAGE_SIZE),
    documents: await Promise.all(documents.map(toStaffDocument)),
  });
};

export const getIdPhotoParams = z.object({
  id: objectId,
  side: z.enum(["front", "back"]),
});

// Get ID Photo Controller
export const getIdPhotoController = async (req: Request, res: Response) => {
  const { id, side } = getIdPhotoParams.parse(req.params);
  const document = await IdDocumentsModel.findById(id).select(`+${side}`);
  const photo = document?.[side];
  if (!document || !photo) throw new HttpError(404, "Photo not found");
  res
    .set({ "Content-Type": "image/webp", "Cache-Control": "no-store" })
    .send(decrypt(photo, String(document.guestId)));
};

export const decideBody = z.object({ uploadedAt: z.iso.datetime() });

const decide = async (req: Request, change: Record<string, unknown>) => {
  const id = objectId.safeParse(req.params.id);
  // The upload time makes sure that staff decide on the photos they saw.
  const { uploadedAt } = decideBody.parse(req.body);
  const document = id.success
    ? await IdDocumentsModel.findOneAndUpdate(
        { _id: id.data, status: "pending", uploadedAt: new Date(uploadedAt) },
        {
          $set: {
            ...change,
            decidedBy: req.staff!.name,
            decidedAt: new Date(),
          },
        },
        { returnDocument: "after" },
      )
    : null;
  if (!document) {
    throw new HttpError(409, "This document has changed. Please open it again");
  }
  const guest = await GuestsModel.findById(document.guestId);
  if (guest) {
    await notifyId(
      document.status === "accepted" ? "id_accepted" : "id_declined",
      guest,
      document.uploadedAt,
      document.declineReason ?? "",
    );
  }
  return toStaffDocument(document);
};

// Accept ID Controller
export const acceptIdController = async (req: Request, res: Response) => {
  res.json(await decide(req, { status: "accepted" }));
};

export const declineIdBody = z.object({
  reason: z.string().trim().min(1, "Tell the guest why").max(500),
});

// Reject ID Controller (the guest is asked to upload it again)
export const declineIdController = async (req: Request, res: Response) => {
  const { reason } = declineIdBody.parse(req.body);
  res.json(await decide(req, { status: "declined", declineReason: reason }));
};
