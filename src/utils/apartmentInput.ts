import { z } from "zod";
import { PHOTO_ROOMS } from "../models/apartments.model";
import { objectId } from "./objectId";
import { isDay } from "./pricing";
import { checkLanguages, languageCode } from "./locale";

export const day = z
  .string()
  .refine(isDay, "Use a date like 2026-12-24")
  .describe("A day in Cairo, such as 2026-12-24");
const egp = z.number().int().positive().max(10_000_000);
const text = (max: number) => z.string().trim().max(max);
export const time = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a time like 14:00")
  .describe("A time of day in Cairo, such as 14:00");

const seasonalPrices = z
  .array(
    z.object({
      name: text(100).min(1),
      from: day,
      to: day,
      price: egp,
      weekendPrice: egp.nullish(),
    }),
  )
  .max(50)
  .superRefine((seasons, ctx) => {
    const sorted = [...seasons].sort((a, b) => a.from.localeCompare(b.from));
    sorted.forEach((season, index) => {
      if (season.to < season.from) {
        ctx.addIssue(`"${season.name}" ends before it starts`);
      }
      const next = sorted[index + 1];
      if (next && next.from <= season.to) {
        ctx.addIssue(`"${season.name}" and "${next.name}" overlap`);
      }
    });
  });

const detail = z.object({
  lang: languageCode.optional(),
  title: text(150).optional(),
  about: text(5000).optional(),
  address: text(500).min(1).optional(),
  rules: z.array(text(300).min(1)).max(50).optional(),
});

const fields = z.object({
  longitude: z.number().min(-180).max(180),
  latitude: z.number().min(-90).max(90),
  area: z.number().positive().max(10_000),
  areaId: objectId,
  guestCapacity: z.number().int().min(1).max(50),
  baths: z.number().int().min(0).max(50),
  bedrooms: z.number().int().min(0).max(50),
  price: egp,
  weekendPrice: egp.nullable(),
  weekendNights: z.array(z.number().int().min(0).max(6)).max(7),
  minStay: z.number().int().min(1).max(90),
  seasonalPrices,
  photos: z
    .array(
      z.object({
        imageId: objectId,
        room: z.enum(PHOTO_ROOMS).default("other"),
        caption: z
          .object({ ar: text(200).default(""), en: text(200).default("") })
          .catchall(text(200))
          .superRefine(checkLanguages)
          .default({ ar: "", en: "" }),
      }),
    )
    .max(60),
  amenityIds: z.array(objectId).max(200),
  // One language uses the X-Locale header. A list saves several at once.
  details: z.union([detail, z.array(detail).min(1).max(50)]),
  checkInGuide: z
    .object({
      enabled: z.boolean(),
      wifiName: text(100),
      wifiPassword: text(100),
      checkInTime: time.nullable(),
      checkOutTime: time.nullable(),
      sendHoursBefore: z.number().int().min(0).max(168).nullable(),
    })
    .partial(),
  visible: z.boolean(),
  featured: z.boolean(),
  guestFavourite: z.boolean(),
  bookingsPaused: z.boolean(),
});

export const updateApartmentBody = fields.partial();

export const createApartmentBody = updateApartmentBody.required({
  longitude: true,
  latitude: true,
  area: true,
  guestCapacity: true,
  baths: true,
  bedrooms: true,
  price: true,
  details: true,
});

export type ApartmentInput = z.infer<typeof updateApartmentBody>;

// "?minPrice=" means the filter is empty, not zero.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    schema.optional(),
  );
const number = z.coerce.number().min(0);

export const searchQuery = z
  .object({
    q: optional(text(100)),
    areaId: optional(objectId),
    minPrice: optional(number),
    maxPrice: optional(number),
    minArea: optional(number),
    maxArea: optional(number),
    // 4 means "4 or more", as in the app's filter.
    bedrooms: optional(number.int()),
    guests: optional(number.int()),
    minRating: optional(number.max(5)),
    amenities: optional(
      z
        .string()
        .transform((value) => value.split(","))
        .pipe(z.array(objectId).max(50)),
    ),
    featured: optional(z.enum(["true", "false"])),
    sort: optional(
      z.enum(["recommended", "price_asc", "price_desc", "rating", "nearest"]),
    ),
    lat: optional(z.coerce.number().min(-90).max(90)),
    lng: optional(z.coerce.number().min(-180).max(180)),
    checkIn: optional(day),
    checkOut: optional(day),
    page: optional(number.int().min(1)),
    limit: optional(number.int().min(1).max(50)),
  })
  .refine(
    (query) =>
      query.sort !== "nearest" ||
      (query.lat !== undefined && query.lng !== undefined),
    { path: ["lat"], message: "Sorting by nearest needs lat and lng" },
  )
  .refine(
    ({ checkIn, checkOut }) =>
      (!checkIn && !checkOut) || (checkIn && checkOut && checkIn < checkOut),
    {
      path: ["checkOut"],
      message: "Send both dates, check-out after check-in",
    },
  );

export type SearchQuery = z.infer<typeof searchQuery>;
