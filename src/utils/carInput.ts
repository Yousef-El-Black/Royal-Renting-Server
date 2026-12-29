import { z } from "zod";
import { CAR_SERVICES } from "../models/carBookings.model";
import { objectId } from "./objectId";
import { cairoTime, isDay } from "./pricing";
import { localText } from "./locale";

const text = (max: number) => z.string().trim().max(max);
const dayPrice = z.number().int().positive().max(10_000_000).nullable();

export const createCarBody = z.object({
  name: localText(100, 1),
  typeId: objectId,
  modelYear: z.number().int().min(1950).max(2100),
  seats: z.number().int().min(1).max(60),
  gearbox: z.enum(["automatic", "manual"]).optional(),
  airConditioning: z.boolean().optional(),
  description: localText(200).optional(),
  color: localText(50).optional(),
  plate: text(20).optional(),
  priceWithDriver: dayPrice.optional(),
  priceSelfDrive: dayPrice.optional(),
  includes: z.array(localText(200, 1)).max(20).optional(),
  photoIds: z.array(objectId).max(30).optional(),
  visible: z.boolean().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export const updateCarBody = createCarBody.partial();

// A day and time on a clock in Cairo, such as "2026-12-24T10:00".
export const localTime = z
  .string()
  .refine((value) => {
    const [day, time] = value.split("T");
    return isDay(day) && /^([01]\d|2[0-3]):[0-5]\d$/.test(time ?? "");
  }, "Use a time in Cairo like 2026-12-24T10:00")
  .describe("A time on a clock in Cairo, such as 2026-12-24T10:00")
  .transform((value) => {
    const [day, time] = value.split("T");
    return { day, time, at: cairoTime(day, time) };
  });

export type LocalTime = z.infer<typeof localTime>;

const place = z.discriminatedUnion("type", [
  // The address of the linked apartment booking.
  z.object({ type: z.literal("apartment") }),
  z.object({ type: z.literal("airport"), text: text(300).min(1) }),
  z.object({ type: z.literal("address"), text: text(300).min(1) }),
]);

export type PlaceInput = z.infer<typeof place>;

export const rentalFields = {
  carId: objectId,
  service: z.enum(CAR_SERVICES),
  pickUp: localTime,
  dropOff: localTime,
  from: place,
  to: place,
  apartmentBookingId: objectId.optional(),
};
