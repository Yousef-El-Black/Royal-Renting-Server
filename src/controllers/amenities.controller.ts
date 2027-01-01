import { Request, Response } from "express";
import { z } from "zod";
import {
  change,
  count,
  create,
  find,
  jsonIncludes,
  remove,
} from "../db/queries";
import AmenitiesTable from "../models/amenities.model";
import ApartmentsTable from "../models/apartments.model";
import { HttpError } from "../utils/httpError";
import { localText, pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

export const amenityBody = z.object({
  name: localText(100, 1),
  icon: z.string().trim().max(100).optional(),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const ORDER = { orderBy: [AmenitiesTable.sortOrder, AmenitiesTable._id] };

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Amenity not found");
  return id.data;
};

// Get Amenities Controller (for guests)
export const getAmenitiesController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const amenities = await find(AmenitiesTable, { visible: true }, ORDER);
  res.json(
    amenities.map((amenity) => ({
      _id: amenity._id,
      name: pickText(amenity.name, lang),
      icon: amenity.icon,
    })),
  );
};

// Get Amenities for the Dashboard Controller
export const manageAmenitiesController = async (
  _req: Request,
  res: Response,
) => {
  res.json(await find(AmenitiesTable, {}, ORDER));
};

// Create Amenity Controller
export const createAmenityController = async (req: Request, res: Response) => {
  const input = amenityBody.parse(req.body);
  const sortOrder = await count(AmenitiesTable);
  res.status(201).json(await create(AmenitiesTable, { sortOrder, ...input }));
};

// Update Amenity Controller
export const updateAmenityController = async (req: Request, res: Response) => {
  const amenity = await change(
    AmenitiesTable,
    { _id: findId(req) },
    amenityBody.partial().parse(req.body),
  );
  if (!amenity) throw new HttpError(404, "Amenity not found");
  res.json(amenity);
};

// Delete Amenity Controller (also removes it from the apartments that have it)
export const deleteAmenityController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (!(await remove(AmenitiesTable, { _id: id }))) {
    throw new HttpError(404, "Amenity not found");
  }
  const apartments = await find(
    ApartmentsTable,
    jsonIncludes(ApartmentsTable.amenityIds, id),
  );
  for (const { _id } of apartments) {
    await change(ApartmentsTable, { _id }, ({ amenityIds }) => ({
      amenityIds: amenityIds.filter((amenityId) => amenityId !== id),
    }));
  }
  res.json({ message: "Amenity deleted successfully" });
};
