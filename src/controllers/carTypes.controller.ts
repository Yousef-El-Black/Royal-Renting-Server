import { Request, Response } from "express";
import { z } from "zod";
import { change, count, create, exists, find, remove } from "../db/queries";
import CarsTable from "../models/cars.model";
import CarTypesTable from "../models/carTypes.model";
import { HttpError } from "../utils/httpError";
import { localText, pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

export const carTypeBody = z.object({
  name: localText(100, 1),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const ORDER = { orderBy: [CarTypesTable.sortOrder, CarTypesTable._id] };

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Car type not found");
  return id.data;
};

// Get Car Types Controller (for guests)
export const getCarTypesController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const types = await find(CarTypesTable, { visible: true }, ORDER);
  res.json(types.map(({ _id, name }) => ({ _id, name: pickText(name, lang) })));
};

// Get Car Types for the Dashboard Controller
export const manageCarTypesController = async (
  _req: Request,
  res: Response,
) => {
  res.json(await find(CarTypesTable, {}, ORDER));
};

// Create Car Type Controller
export const createCarTypeController = async (req: Request, res: Response) => {
  const input = carTypeBody.parse(req.body);
  const sortOrder = await count(CarTypesTable);
  res.status(201).json(await create(CarTypesTable, { sortOrder, ...input }));
};

// Update Car Type Controller
export const updateCarTypeController = async (req: Request, res: Response) => {
  const type = await change(
    CarTypesTable,
    { _id: findId(req) },
    carTypeBody.partial().parse(req.body),
  );
  if (!type) throw new HttpError(404, "Car type not found");
  res.json(type);
};

// Delete Car Type Controller
export const deleteCarTypeController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (await exists(CarsTable, { typeId: id })) {
    throw new HttpError(409, "Move this type's cars first, or hide it");
  }
  if (!(await remove(CarTypesTable, { _id: id }))) {
    throw new HttpError(404, "Car type not found");
  }
  res.json({ message: "Car type deleted successfully" });
};
