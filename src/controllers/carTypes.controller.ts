import { Request, Response } from "express";
import { z } from "zod";
import CarsModel from "../models/cars.model";
import CarTypesModel from "../models/carTypes.model";
import { HttpError } from "../utils/httpError";
import { localText, pickText, requestLanguage } from "../utils/locale";
import { objectId } from "../utils/objectId";

export const carTypeBody = z.object({
  name: localText(100, 1),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

const findId = (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  if (!id.success) throw new HttpError(404, "Car type not found");
  return id.data;
};

// Get Car Types Controller (for guests)
export const getCarTypesController = async (req: Request, res: Response) => {
  const lang = requestLanguage(req);
  const types = await CarTypesModel.find({ visible: true }).sort({
    sortOrder: 1,
    _id: 1,
  });
  res.json(types.map(({ _id, name }) => ({ _id, name: pickText(name, lang) })));
};

// Get Car Types for the Dashboard Controller
export const manageCarTypesController = async (
  _req: Request,
  res: Response,
) => {
  res.json(await CarTypesModel.find().sort({ sortOrder: 1, _id: 1 }));
};

// Create Car Type Controller
export const createCarTypeController = async (req: Request, res: Response) => {
  const input = carTypeBody.parse(req.body);
  const sortOrder = await CarTypesModel.countDocuments();
  res.status(201).json(await CarTypesModel.create({ sortOrder, ...input }));
};

// Update Car Type Controller
export const updateCarTypeController = async (req: Request, res: Response) => {
  const type = await CarTypesModel.findByIdAndUpdate(
    findId(req),
    { $set: carTypeBody.partial().parse(req.body) },
    { returnDocument: "after" },
  );
  if (!type) throw new HttpError(404, "Car type not found");
  res.json(type);
};

// Delete Car Type Controller
export const deleteCarTypeController = async (req: Request, res: Response) => {
  const id = findId(req);
  if (await CarsModel.exists({ typeId: id })) {
    throw new HttpError(409, "Move this type's cars first, or hide it");
  }
  if (!(await CarTypesModel.findByIdAndDelete(id))) {
    throw new HttpError(404, "Car type not found");
  }
  res.json({ message: "Car type deleted successfully" });
};
