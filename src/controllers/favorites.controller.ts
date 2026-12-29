import { Request, Response } from "express";
import ApartmentsModel from "../models/apartments.model";
import FavoritesModel from "../models/favorites.model";
import { toGuestView } from "../utils/apartmentViews";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";

const readId = (req: Request) => {
  const id = objectId.safeParse(req.params.apartmentId);
  if (!id.success) throw new HttpError(404, "Apartment not found");
  return id.data;
};

// Get My Favorites Controller (last saved first)
export const getFavoritesController = async (req: Request, res: Response) => {
  const saved = await FavoritesModel.find({ guestId: req.guest!._id }).sort({
    _id: -1,
  });
  const apartments = await ApartmentsModel.find({
    _id: { $in: saved.map((favorite) => favorite.apartmentId) },
    visible: { $ne: false },
  });
  const order = saved.map((favorite) => String(favorite.apartmentId));
  apartments.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  res.json(await toGuestView(req, apartments));
};

// Save Favorite Controller
export const addFavoriteController = async (req: Request, res: Response) => {
  const apartmentId = readId(req);
  const exists = await ApartmentsModel.exists({
    _id: apartmentId,
    visible: { $ne: false },
  });
  if (!exists) throw new HttpError(404, "Apartment not found");
  const favorite = { guestId: req.guest!._id, apartmentId };
  try {
    await FavoritesModel.updateOne(favorite, {}, { upsert: true });
  } catch (err) {
    // Two quick taps on the heart. It is saved either way.
    if ((err as { code?: number }).code !== 11000) throw err;
  }
  res.json({ favorite: true });
};

// Remove Favorite Controller
export const removeFavoriteController = async (req: Request, res: Response) => {
  await FavoritesModel.deleteOne({
    guestId: req.guest!._id,
    apartmentId: readId(req),
  });
  res.json({ favorite: false });
};
