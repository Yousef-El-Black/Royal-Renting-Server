import { Request, Response } from "express";
import { z } from "zod";
import ApartmentsModel from "../models/apartments.model";
import AreasModel from "../models/areas.model";
import { HttpError } from "../utils/httpError";
import { requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

const text = z.string().trim().min(1).max(100);
const body = z.object({
  name: z.object({ ar: text, en: text }),
  city: z.object({ ar: text, en: text }),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const countByArea = async (filter: object) => {
  const counts = await ApartmentsModel.aggregate<{ _id: unknown; count: number }>(
    [{ $match: filter }, { $group: { _id: "$areaId", count: { $sum: 1 } } }],
  );
  return new Map(counts.map(({ _id, count }) => [String(_id), count]));
};

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Area not found");
  return id.data;
};

// Get Areas Controller (for guests)
export const getAreasController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const [areas, counts] = await Promise.all([
    AreasModel.find({ visible: true }).sort({ sortOrder: 1, _id: 1 }),
    countByArea({ visible: { $ne: false } }),
  ]);
  res.json(
    areas.map((area) => ({
      _id: area._id,
      name: area.name?.[lang],
      city: area.city?.[lang],
      apartmentCount: counts.get(area.id) ?? 0,
    })),
  );
};

// Get Areas for the Dashboard Controller
export const manageAreasController = async (_req: Request, res: Response) => {
  const [areas, counts] = await Promise.all([
    AreasModel.find().sort({ sortOrder: 1, _id: 1 }),
    countByArea({}),
  ]);
  res.json(
    areas.map((area) => ({
      ...area.toObject(),
      apartmentCount: counts.get(area.id) ?? 0,
    })),
  );
};

// Create Area Controller
export const createAreaController = async (req: Request, res: Response) => {
  const input = body.parse(req.body);
  const sortOrder = await AreasModel.countDocuments();
  res.status(201).json(await AreasModel.create({ sortOrder, ...input }));
};

// Update Area Controller
export const updateAreaController = async (req: Request, res: Response) => {
  const area = await AreasModel.findByIdAndUpdate(
    findId(req),
    { $set: body.partial().parse(req.body) },
    { returnDocument: "after" },
  );
  if (!area) throw new HttpError(404, "Area not found");
  res.json(area);
};

// Delete Area Controller
export const deleteAreaController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (await ApartmentsModel.exists({ areaId: id })) {
    throw new HttpError(409, "Move this area's apartments first, or hide it");
  }
  if (!(await AreasModel.findByIdAndDelete(id))) {
    throw new HttpError(404, "Area not found");
  }
  res.json({ message: "Area deleted successfully" });
};
