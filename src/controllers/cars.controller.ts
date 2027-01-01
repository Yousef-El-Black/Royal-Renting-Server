import { Request, Response } from "express";
import { SQL, asc, eq, gt, notInArray } from "drizzle-orm";
import { z } from "zod";
import { newId } from "../db/columns";
import {
  change,
  count,
  create,
  exists,
  find,
  findOne,
  remove,
} from "../db/queries";
import { getRules } from "../models/bookingRules.model";
import CarBlocksTable, { CAR_BLOCK_REASONS } from "../models/carBlocks.model";
import CarBookingsTable, { CAR_SERVICES } from "../models/carBookings.model";
import CarsTable, { Car } from "../models/cars.model";
import CarTypesTable from "../models/carTypes.model";
import SchedulesTable from "../models/schedules.model";
import { day } from "../utils/apartmentInput";
import { expireUnpaidCars, priceRental } from "../utils/carBookings";
import { createCarBody, localTime, updateCarBody } from "../utils/carInput";
import { toGuestCars, toStaffCars } from "../utils/carViews";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages, imageExists } from "../utils/images";
import { objectId } from "../utils/objectId";
import { cairoTime, countNights, todayInCairo } from "../utils/pricing";
import { busyIds, busyPeriods, release, reserve } from "../utils/schedules";

const ORDER = { orderBy: [CarsTable.sortOrder, CarsTable._id] };

const findCar = async (req: Request, filter?: SQL) => {
  const id = objectId.safeParse(req.params.id);
  const car = id.success
    ? await findOne(CarsTable, [{ _id: id.data }, filter])
    : null;
  if (!car) throw new HttpError(404, "Car not found");
  return car;
};
const findVisibleCar = (req: Request) =>
  findCar(req, eq(CarsTable.visible, true));

const checkCar = async (
  car: Pick<Car, "typeId"> &
    Partial<Pick<Car, "priceWithDriver" | "priceSelfDrive" | "photoIds">>,
) => {
  if (!car.priceWithDriver && !car.priceSelfDrive) {
    throw new HttpError(
      400,
      "Set a price with a driver, for self-drive, or both",
    );
  }
  if (!(await exists(CarTypesTable, { _id: car.typeId }))) {
    throw new HttpError(400, "This car type doesn't exist");
  }
  for (const imageId of car.photoIds ?? []) {
    if (!(await imageExists(imageId))) {
      throw new HttpError(400, "Upload the photo before adding it");
    }
  }
};

export const getCarsQuery = z.object({
  typeId: objectId.optional(),
  service: z.enum(CAR_SERVICES).optional(),
  // Send both to get only the cars that are free.
  pickUp: localTime.optional(),
  dropOff: localTime.optional(),
});

// Get Cars Controller (for guests)
export const getCarsController = async (req: Request, res: Response) => {
  const { typeId, service, pickUp, dropOff } = getCarsQuery.parse(req.query);
  if (!pickUp !== !dropOff || (pickUp && dropOff && dropOff.at <= pickUp.at)) {
    throw new HttpError(400, "Send both times, drop-off after pick-up");
  }
  const cars = await find(
    CarsTable,
    [
      { visible: true, ...(typeId && { typeId }) },
      service === "with_driver" ? gt(CarsTable.priceWithDriver, 0) : undefined,
      service === "self_drive" ? gt(CarsTable.priceSelfDrive, 0) : undefined,
      pickUp && dropOff
        ? notInArray(
            CarsTable._id,
            await busyIds({ from: pickUp.at, to: dropOff.at }),
          )
        : undefined,
    ],
    ORDER,
  );
  res.json(await toGuestCars(req, cars));
};

// Get Car Controller (for guests)
export const getCarController = async (req: Request, res: Response) => {
  const [car] = await toGuestCars(req, [await findVisibleCar(req)]);
  res.json(car);
};

// Get Car Availability Controller (periods to disable in the date picker)
export const getCarAvailabilityController = async (
  req: Request,
  res: Response,
) => {
  const car = await findVisibleCar(req);
  res.json({ busy: await busyPeriods(car._id) });
};

export const quoteCarQuery = z.object({
  service: z.enum(CAR_SERVICES),
  pickUp: localTime,
  dropOff: localTime,
  // True when the car is delivered to or left at the airport.
  airport: z.enum(["true", "false"]).default("false"),
});

// Price a Rental Controller
export const quoteCarController = async (req: Request, res: Response) => {
  const { airport, ...rental } = quoteCarQuery.parse(req.query);
  const car = await findVisibleCar(req);
  const price = priceRental(car, await getRules(), {
    ...rental,
    airport: airport === "true",
  });
  const busy = await busyIds({ from: rental.pickUp.at, to: rental.dropOff.at });
  if (busy.includes(car._id)) {
    throw new HttpError(409, "The car isn't free at this time");
  }
  res.json(price);
};

// Get Cars for the Dashboard Controller
export const manageCarsController = async (req: Request, res: Response) => {
  res.json(await toStaffCars(req, await find(CarsTable, {}, ORDER)));
};

// Create Car Controller
export const createCarController = async (req: Request, res: Response) => {
  const input = createCarBody.parse(req.body);
  await checkCar(input);
  const car = await create(CarsTable, {
    sortOrder: await count(CarsTable),
    ...input,
  });
  res.status(201).json((await toStaffCars(req, [car]))[0]);
};

// Update Car Controller
export const updateCarController = async (req: Request, res: Response) => {
  const input = updateCarBody.parse(req.body);
  const old = await findCar(req);
  await checkCar({ ...old, ...input });
  const car = await change(CarsTable, { _id: old._id }, input);
  await deleteUnusedImages(old.photoIds);
  res.json((await toStaffCars(req, [car!]))[0]);
};

// Delete Car Controller
export const deleteCarController = async (req: Request, res: Response) => {
  const car = await findCar(req);
  await expireUnpaidCars();
  const busy = await exists(CarBookingsTable, [
    { carId: car._id, status: ["awaiting_payment", "confirmed"] },
    gt(CarBookingsTable.dropOffAt, new Date()),
  ]);
  if (busy) {
    throw new HttpError(409, "This car has upcoming bookings. Hide it instead");
  }
  await remove(CarsTable, { _id: car._id });
  await remove(CarBlocksTable, { carId: car._id });
  await remove(SchedulesTable, { resourceId: car._id });
  await deleteUnusedImages(car.photoIds);
  res.json({ message: "Car deleted successfully" });
};

// Get Blocked Periods Controller
export const getCarBlocksController = async (req: Request, res: Response) => {
  const car = await findCar(req);
  res.json(
    await find(
      CarBlocksTable,
      [{ carId: car._id }, gt(CarBlocksTable.to, todayInCairo())],
      { orderBy: [asc(CarBlocksTable.from)] },
    ),
  );
};

export const createCarBlockBody = z.object({
  from: day,
  to: day,
  reason: z.enum(CAR_BLOCK_REASONS),
  note: z.string().trim().max(500).default(""),
});

// Block Dates Controller
export const createCarBlockController = async (req: Request, res: Response) => {
  const input = createCarBlockBody.parse(req.body);
  const count = countNights(input.from, input.to);
  if (count < 1 || count > 400) {
    throw new HttpError(400, "Choose a period of 1 to 400 days");
  }
  const car = await findCar(req);
  const _id = newId();
  await reserve(
    car._id,
    _id,
    { from: cairoTime(input.from, "00:00"), to: cairoTime(input.to, "00:00") },
    "The car isn't free on these dates",
  );
  try {
    const block = await create(CarBlocksTable, {
      _id,
      carId: car._id,
      ...input,
      createdBy: req.staff!.name,
    });
    res.status(201).json(block);
  } catch (err) {
    await release(car._id, _id);
    throw err;
  }
};

// Remove Block Controller
export const deleteCarBlockController = async (req: Request, res: Response) => {
  const car = await findCar(req);
  const id = objectId.safeParse(req.params.blockId);
  if (
    !id.success ||
    !(await remove(CarBlocksTable, { _id: id.data, carId: car._id }))
  ) {
    throw new HttpError(404, "Blocked period not found");
  }
  await release(car._id, id.data);
  res.json({ message: "The dates are free again" });
};
