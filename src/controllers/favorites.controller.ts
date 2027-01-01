import { desc } from "drizzle-orm";
import { Request, Response } from "express";
import { exists, find, remove, upsert } from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import FavoritesTable from "../models/favorites.model";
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
  const saved = await find(
    FavoritesTable,
    { guestId: req.guest!._id },
    { orderBy: [desc(FavoritesTable._id)] },
  );
  const order = saved.map((favorite) => favorite.apartmentId);
  const apartments = await find(ApartmentsTable, {
    _id: order,
    visible: true,
  });
  apartments.sort((a, b) => order.indexOf(a._id) - order.indexOf(b._id));
  res.json(await toGuestView(req, apartments));
};

// Save Favorite Controller
export const addFavoriteController = async (req: Request, res: Response) => {
  const apartmentId = readId(req);
  if (!(await exists(ApartmentsTable, { _id: apartmentId, visible: true }))) {
    throw new HttpError(404, "Apartment not found");
  }
  // Saving it again, as with two quick taps on the heart, changes nothing.
  await upsert(FavoritesTable, { guestId: req.guest!._id, apartmentId }, {});
  res.json({ favorite: true });
};

// Remove Favorite Controller
export const removeFavoriteController = async (req: Request, res: Response) => {
  await remove(FavoritesTable, {
    guestId: req.guest!._id,
    apartmentId: readId(req),
  });
  res.json({ favorite: false });
};
