import { Request, Response } from "express";
import { z } from "zod";
import { change, create, exists, find, findById, remove } from "../db/queries";
import CarBookingsTable from "../models/carBookings.model";
import DriversTable from "../models/drivers.model";
import SchedulesTable from "../models/schedules.model";
import { day } from "../utils/apartmentInput";
import { toStaffDrivers } from "../utils/carViews";
import { HttpError } from "../utils/httpError";
import { objectId } from "../utils/objectId";

export const driverBody = z.object({
  name: z.string().trim().min(2).max(100),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[\d\s-]{7,20}$/, "Enter a valid phone number"),
  licenceValidUntil: day,
  rating: z.number().min(0).max(5).nullable().optional(),
  active: z.boolean().optional(),
});

const findDriver = async (req: Request) => {
  const id = objectId.safeParse(req.params.id);
  const driver = id.success ? await findById(DriversTable, id.data) : null;
  if (!driver) throw new HttpError(404, "Driver not found");
  return driver;
};

// Get Drivers Controller
export const getDriversController = async (_req: Request, res: Response) => {
  res.json(
    await toStaffDrivers(
      await find(DriversTable, {}, { orderBy: [DriversTable.name] }),
    ),
  );
};

// Create Driver Controller
export const createDriverController = async (req: Request, res: Response) => {
  const driver = await create(DriversTable, driverBody.parse(req.body));
  res.status(201).json((await toStaffDrivers([driver]))[0]);
};

// Update Driver Controller
export const updateDriverController = async (req: Request, res: Response) => {
  const input = driverBody.partial().parse(req.body);
  const { _id } = await findDriver(req);
  const driver = await change(DriversTable, { _id }, input);
  res.json((await toStaffDrivers([driver!]))[0]);
};

// Delete Driver Controller
export const deleteDriverController = async (req: Request, res: Response) => {
  const driver = await findDriver(req);
  if (await exists(CarBookingsTable, { driverId: driver._id })) {
    // Their name belongs to the history of these trips.
    throw new HttpError(
      409,
      "This driver has trips. Make them inactive instead",
    );
  }
  await remove(DriversTable, { _id: driver._id });
  await remove(SchedulesTable, { resourceId: driver._id });
  res.json({ message: "Driver deleted successfully" });
};
