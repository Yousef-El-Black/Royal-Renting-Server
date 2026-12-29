import { Request, Response } from "express";
import { z } from "zod";
import AmenitiesModel from "../models/amenities.model";
import ApartmentsModel from "../models/apartments.model";
import { HttpError } from "../utils/httpError";
import { requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

const text = z.string().trim().min(1).max(100);
const body = z.object({
  name: z.object({ ar: text, en: text }),
  icon: z.string().trim().max(100).optional(),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Amenity not found");
  return id.data;
};

// Get Amenities Controller (for guests)
export const getAmenitiesController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const amenities = await AmenitiesModel.find({ visible: true }).sort({
    sortOrder: 1,
    _id: 1,
  });
  res.json(
    amenities.map((amenity) => ({
      _id: amenity._id,
      name: amenity.name?.[lang],
      icon: amenity.icon,
    })),
  );
};

// Get Amenities for the Dashboard Controller
export const manageAmenitiesController = async (
  _req: Request,
  res: Response,
) => {
  res.json(await AmenitiesModel.find().sort({ sortOrder: 1, _id: 1 }));
};

// Create Amenity Controller
export const createAmenityController = async (req: Request, res: Response) => {
  const input = body.parse(req.body);
  const sortOrder = await AmenitiesModel.countDocuments();
  res.status(201).json(await AmenitiesModel.create({ sortOrder, ...input }));
};

// Update Amenity Controller
export const updateAmenityController = async (req: Request, res: Response) => {
  const amenity = await AmenitiesModel.findByIdAndUpdate(
    findId(req),
    { $set: body.partial().parse(req.body) },
    { returnDocument: "after" },
  );
  if (!amenity) throw new HttpError(404, "Amenity not found");
  res.json(amenity);
};

// Delete Amenity Controller (also removes it from the apartments that have it)
export const deleteAmenityController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (!(await AmenitiesModel.findByIdAndDelete(id))) {
    throw new HttpError(404, "Amenity not found");
  }
  await ApartmentsModel.updateMany(
    { amenityIds: id },
    { $pull: { amenityIds: id } },
  );
  res.json({ message: "Amenity deleted successfully" });
};
