import { Request, Response } from "express";
import { z } from "zod";
import {
  change,
  count,
  countBy,
  create,
  exists,
  find,
  remove,
} from "../db/queries";
import ApartmentsTable from "../models/apartments.model";
import AreasTable from "../models/areas.model";
import { HttpError } from "../utils/httpError";
import { localText, pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

export const areaBody = z.object({
  name: localText(100, 1),
  city: localText(100, 1),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const ORDER = { orderBy: [AreasTable.sortOrder, AreasTable._id] };

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Area not found");
  return id.data;
};

// Get Areas Controller (for guests)
export const getAreasController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const [areas, counts] = await Promise.all([
    find(AreasTable, { visible: true }, ORDER),
    countBy(ApartmentsTable, ApartmentsTable.areaId, { visible: true }),
  ]);
  res.json(
    areas.map((area) => ({
      _id: area._id,
      name: pickText(area.name, lang),
      city: pickText(area.city, lang),
      apartmentCount: counts.get(area._id) ?? 0,
    })),
  );
};

// Get Areas for the Dashboard Controller
export const manageAreasController = async (_req: Request, res: Response) => {
  const [areas, counts] = await Promise.all([
    find(AreasTable, {}, ORDER),
    countBy(ApartmentsTable, ApartmentsTable.areaId),
  ]);
  res.json(
    areas.map((area) => ({
      ...area,
      apartmentCount: counts.get(area._id) ?? 0,
    })),
  );
};

// Create Area Controller
export const createAreaController = async (req: Request, res: Response) => {
  const input = areaBody.parse(req.body);
  const sortOrder = await count(AreasTable);
  res.status(201).json(await create(AreasTable, { sortOrder, ...input }));
};

// Update Area Controller
export const updateAreaController = async (req: Request, res: Response) => {
  const area = await change(
    AreasTable,
    { _id: findId(req) },
    areaBody.partial().parse(req.body),
  );
  if (!area) throw new HttpError(404, "Area not found");
  res.json(area);
};

// Delete Area Controller
export const deleteAreaController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (await exists(ApartmentsTable, { areaId: id })) {
    throw new HttpError(409, "Move this area's apartments first, or hide it");
  }
  if (!(await remove(AreasTable, { _id: id }))) {
    throw new HttpError(404, "Area not found");
  }
  res.json({ message: "Area deleted successfully" });
};
