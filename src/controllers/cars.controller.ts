import { Request, Response } from "express";
import { Types } from "mongoose";
import { z } from "zod";
import { getRules } from "../models/bookingRules.model";
import CarBlocksModel, { CAR_BLOCK_REASONS } from "../models/carBlocks.model";
import CarBookingsModel, { CAR_SERVICES } from "../models/carBookings.model";
import CarsModel, { Car } from "../models/cars.model";
import CarTypesModel from "../models/carTypes.model";
import SchedulesModel from "../models/schedules.model";
import { day } from "../utils/apartmentInput";
import { expireUnpaidCars, priceRental } from "../utils/carBookings";
import { createCarBody, localTime, updateCarBody } from "../utils/carInput";
import { toGuestCars, toStaffCars } from "../utils/carViews";
import { HttpError } from "../utils/httpError";
import { deleteUnusedImages, imageExists } from "../utils/images";
import { objectId } from "../utils/objectId";
import { cairoTime, countNights, todayInCairo } from "../utils/pricing";
import { busyIds, busyPeriods, release, reserve } from "../utils/schedules";

const ORDER = { sortOrder: 1, _id: 1 } as const;

const findCar = async (req: Request, filter = {}) => {
  const id = objectId.safeParse(req.params.id);
  const car = id.success
    ? await CarsModel.findOne({ _id: id.data, ...filter })
    : null;
  if (!car) throw new HttpError(404, "Car not found");
  return car;
};
const findVisibleCar = (req: Request) => findCar(req, { visible: true });

const checkCar = async (car: Car) => {
  if (!car.priceWithDriver && !car.priceSelfDrive) {
    throw new HttpError(
      400,
      "Set a price with a driver, for self-drive, or both",
    );
  }
  if (!(await CarTypesModel.exists({ _id: car.typeId }))) {
    throw new HttpError(400, "This car type doesn't exist");
  }
  for (const imageId of car.photoIds) {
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
  const cars = await CarsModel.find({
    visible: true,
    ...(typeId && { typeId }),
    ...(service === "with_driver" && { priceWithDriver: { $gt: 0 } }),
    ...(service === "self_drive" && { priceSelfDrive: { $gt: 0 } }),
    ...(pickUp &&
      dropOff && {
        _id: { $nin: await busyIds({ from: pickUp.at, to: dropOff.at }) },
      }),
  }).sort(ORDER);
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
  if (busy.some((id) => car._id.equals(id))) {
    throw new HttpError(409, "The car isn't free at this time");
  }
  res.json(price);
};

// Get Cars for the Dashboard Controller
export const manageCarsController = async (req: Request, res: Response) => {
  res.json(await toStaffCars(req, await CarsModel.find().sort(ORDER)));
};

// Create Car Controller
export const createCarController = async (req: Request, res: Response) => {
  const input = createCarBody.parse(req.body);
  const car = new CarsModel({
    sortOrder: await CarsModel.countDocuments(),
    ...input,
  });
  await checkCar(car);
  await car.save();
  res.status(201).json((await toStaffCars(req, [car]))[0]);
};

// Update Car Controller
export const updateCarController = async (req: Request, res: Response) => {
  const input = updateCarBody.parse(req.body);
  const car = await findCar(req);
  const oldPhotos = [...car.photoIds];
  car.set(input);
  await checkCar(car);
  await car.save();
  await deleteUnusedImages(oldPhotos);
  res.json((await toStaffCars(req, [car]))[0]);
};

// Delete Car Controller
export const deleteCarController = async (req: Request, res: Response) => {
  const car = await findCar(req);
  await expireUnpaidCars();
  const busy = await CarBookingsModel.exists({
    carId: car._id,
    status: { $in: ["awaiting_payment", "confirmed"] },
    dropOffAt: { $gt: new Date() },
  });
  if (busy) {
    throw new HttpError(409, "This car has upcoming bookings. Hide it instead");
  }
  await car.deleteOne();
  await CarBlocksModel.deleteMany({ carId: car._id });
  await SchedulesModel.deleteOne({ _id: car._id });
  await deleteUnusedImages(car.photoIds);
  res.json({ message: "Car deleted successfully" });
};

// Get Blocked Periods Controller
export const getCarBlocksController = async (req: Request, res: Response) => {
  const car = await findCar(req);
  res.json(
    await CarBlocksModel.find({
      carId: car._id,
      to: { $gt: todayInCairo() },
    }).sort({ from: 1 }),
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
  const _id = new Types.ObjectId();
  await reserve(
    car._id,
    _id,
    { from: cairoTime(input.from, "00:00"), to: cairoTime(input.to, "00:00") },
    "The car isn't free on these dates",
  );
  try {
    const block = await CarBlocksModel.create({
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
  const block = id.success
    ? await CarBlocksModel.findOneAndDelete({ _id: id.data, carId: car._id })
    : null;
  if (!block) throw new HttpError(404, "Blocked period not found");
  await release(car._id, block._id);
  res.json({ message: "The dates are free again" });
};
