import { Request, Response } from "express";
import { asc, desc, gte } from "drizzle-orm";
import { z } from "zod";
import {
  change,
  count,
  create,
  find,
  findById,
  findOne,
  lockOne,
  pageOf,
  remove,
  transaction,
  update,
  upsert,
} from "../db/queries";
import BookingsTable from "../models/bookings.model";
import GuestsTable from "../models/guests.model";
import IdDocumentsTable, {
  ID_TYPES,
  IdDocument,
  IdPhotosTable,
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
    toIdStatus(await findOne(IdDocumentsTable, { guestId: req.guest!._id })),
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
    encrypt(await toWebp(file.buffer), guestId);
  const photos = [
    { guestId, side: "front" as const, data: await seal(front) },
    ...(type === "national_id"
      ? [{ guestId, side: "back" as const, data: await seal(back) }]
      : []),
  ];
  const document = {
    type,
    status: "pending" as const,
    uploadedAt: new Date(),
    declineReason: null,
    decidedBy: null,
    decidedAt: null,
  };
  await transaction(async (tx) => {
    await upsert(IdDocumentsTable, { guestId, ...document }, {}, tx);
    const saved = await lockOne(tx, IdDocumentsTable, { guestId });
    if (saved!.status === "accepted") {
      throw new HttpError(409, "Your ID is already verified");
    }
    await update(IdDocumentsTable, { guestId }, document, tx);
    await remove(IdPhotosTable, { guestId }, tx);
    for (const photo of photos) await create(IdPhotosTable, photo, tx);
  });
  res
    .status(201)
    .json(toIdStatus(await findOne(IdDocumentsTable, { guestId })));
};

const nextStay = async (guestId: string) => {
  const booking = await findOne(
    BookingsTable,
    [
      { guestId, status: "confirmed" },
      gte(BookingsTable.checkOut, todayInCairo()),
    ],
    { orderBy: [asc(BookingsTable.checkIn)] },
  );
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
  const guest = await findById(GuestsTable, document.guestId);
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
    count(IdDocumentsTable, { status: "pending" }),
    count(IdDocumentsTable, { status: tab }),
    find(
      IdDocumentsTable,
      { status: tab },
      {
        // The one waiting longest comes first.
        orderBy: [
          (tab === "pending" ? asc : desc)(IdDocumentsTable.uploadedAt),
        ],
        ...pageOf(page, PAGE_SIZE),
      },
    ),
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
  const document = await findById(IdDocumentsTable, id);
  const photo =
    document &&
    (await findOne(IdPhotosTable, { guestId: document.guestId, side }));
  if (!photo) throw new HttpError(404, "Photo not found");
  res
    .set({ "Content-Type": "image/webp", "Cache-Control": "no-store" })
    .send(decrypt(photo.data, photo.guestId));
};

export const decideBody = z.object({ uploadedAt: z.iso.datetime() });

const decide = async (
  req: Request,
  decision: Pick<IdDocument, "status"> & { declineReason?: string },
) => {
  const id = objectId.safeParse(req.params.id);
  // The upload time makes sure that staff decide on the photos they saw.
  const { uploadedAt } = decideBody.parse(req.body);
  const document = id.success
    ? await change(
        IdDocumentsTable,
        { _id: id.data, status: "pending", uploadedAt: new Date(uploadedAt) },
        {
          ...decision,
          decidedBy: req.staff!.name,
          decidedAt: new Date(),
        },
      )
    : null;
  if (!document) {
    throw new HttpError(409, "This document has changed. Please open it again");
  }
  const guest = await findById(GuestsTable, document.guestId);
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
