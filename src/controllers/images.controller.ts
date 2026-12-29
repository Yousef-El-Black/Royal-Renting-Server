import { Request, Response } from "express";
import { HttpError } from "../utils/httpError";
import { imageExists, imageUrl, openImage, saveImage } from "../utils/images";
import { objectId } from "../utils/objectId";

// Upload Photo Controller
export const uploadImageController = async (req: Request, res: Response) => {
  if (!req.file)
    throw new HttpError(400, 'Send one photo in the "image" field');
  const imageId = await saveImage(req.file.buffer);
  res.status(201).json({ imageId, url: imageUrl(req, imageId) });
};

// Get Photo Controller
export const getImageController = async (req: Request, res: Response) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success || !(await imageExists(id.data))) {
    throw new HttpError(404, "Photo not found");
  }
  res.set({
    "Content-Type": "image/webp",
    // An uploaded photo never changes, so it can be cached for good.
    "Cache-Control": "public, max-age=31536000, immutable",
    // Lets the dashboard show photos from another address.
    "Cross-Origin-Resource-Policy": "cross-origin",
  });
  openImage(id.data)
    .on("error", (err) => {
      console.error("Failed to read photo:", err);
      res.destroy();
    })
    .pipe(res);
};
