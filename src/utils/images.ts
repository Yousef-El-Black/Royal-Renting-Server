import { Request } from "express";
import { or } from "drizzle-orm";
import sharp from "sharp";
import { contains, create, exists, findById, remove } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import CarsTable from "../models/cars.model";
import ContentTable from "../models/content.model";
import GuestsTable from "../models/guests.model";
import ImagesTable from "../models/images.model";
import OnboardingTable from "../models/preferences.model";
import ReviewsTable from "../models/reviews.model";
import { HttpError } from "./httpError";

// Photos are kept in the database, because hosting disks can be wiped on every
// deploy. To move them to a storage service, change only this file.

export const toWebp = async (file: Buffer) => {
  try {
    // Also drops the photo's metadata, which can include where it was taken.
    return await sharp(file, { limitInputPixels: 60_000_000 })
      .rotate()
      .resize({
        width: 2000,
        height: 2000,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
  } catch {
    throw new HttpError(400, "This file is not a photo we can read");
  }
};

export const saveImage = async (file: Buffer) =>
  (await create(ImagesTable, { data: await toWebp(file) }))._id;

export const imageExists = (id: string) => exists(ImagesTable, { _id: id });

export const readImage = async (id: string) =>
  (await findById(ImagesTable, id))?.data ?? null;

export const imageUrl = (req: Request, id: string) =>
  `${req.protocol}://${req.get("host")}/api/images/${id}`;

const isUsed = async (id: string) =>
  (await exists(
    ApartmentsTable,
    or(
      contains(ApartmentsTable.photos, id),
      contains(ApartmentsTable.draft, id),
    ),
  )) ||
  (await exists(CarsTable, contains(CarsTable.photoIds, id))) ||
  (await exists(ReviewsTable, contains(ReviewsTable.photoIds, id))) ||
  (await exists(GuestsTable, { photoId: id })) ||
  (await exists(OnboardingTable, contains(OnboardingTable.image, id))) ||
  (await exists(
    ContentTable,
    or(contains(ContentTable.draft, id), contains(ContentTable.published, id)),
  ));

export const deleteUnusedImages = async (ids: string[]) => {
  for (const id of ids) {
    if (!(await isUsed(id))) await remove(ImagesTable, { _id: id });
  }
};
