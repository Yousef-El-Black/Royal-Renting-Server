import { Request } from "express";
import mongoose, { Types } from "mongoose";
import sharp from "sharp";
import ApartmentsModel from "../models/apartments.model";
import CarsModel from "../models/cars.model";
import ContentModel from "../models/content.model";
import GuestsModel from "../models/guests.model";
import PreferencesModel from "../models/preferences.model";
import ReviewsModel from "../models/reviews.model";
import { HttpError } from "./httpError";

// Photos are kept in MongoDB (GridFS), because hosting disks can be wiped on
// every deploy. To move them to a storage service, change only this file.
const bucket = () => {
  const { db } = mongoose.connection;
  if (!db) throw new HttpError(503, "The database is not connected");
  return new mongoose.mongo.GridFSBucket(db, { bucketName: "images" });
};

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

export const saveImage = async (file: Buffer) => {
  const webp = await toWebp(file);
  const upload = bucket().openUploadStream("photo.webp");
  await new Promise<void>((resolve, reject) => {
    upload.once("finish", () => resolve()).once("error", reject);
    upload.end(webp);
  });
  return upload.id as Types.ObjectId;
};

export const imageExists = async (id: Types.ObjectId) =>
  (await bucket().find({ _id: id }).limit(1).toArray()).length > 0;

export const openImage = (id: Types.ObjectId) =>
  bucket().openDownloadStream(id);

export const imageUrl = (req: Request, id: unknown) =>
  `${req.protocol}://${req.get("host")}/api/images/${id}`;

export const deleteUnusedImages = async (ids: Types.ObjectId[]) => {
  if (!ids.length) return;
  const content = JSON.stringify(
    await ContentModel.find({}, { draft: 1, published: 1 }).lean(),
  );
  for (const id of ids) {
    const used =
      content.includes(String(id)) ||
      (await ApartmentsModel.exists({
        $or: [{ "photos.imageId": id }, { "draft.changes.photos.imageId": id }],
      })) ||
      (await CarsModel.exists({ photoIds: id })) ||
      (await ReviewsModel.exists({ photoIds: id })) ||
      (await GuestsModel.exists({ photoId: id })) ||
      (await PreferencesModel.exists({
        "onboarding.image": { $regex: String(id) },
      }));
    if (used) continue;
    await bucket()
      .delete(id)
      .catch((err) => console.error("Failed to delete photo:", err));
  }
};
