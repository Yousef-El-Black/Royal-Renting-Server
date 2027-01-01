import {
  boolean,
  double,
  index,
  int,
  mysqlTable,
} from "drizzle-orm/mysql-core";
import { idColumn, json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

export const PHOTO_ROOMS = [
  "living_room",
  "bedroom",
  "kitchen",
  "bathroom",
  "other",
] as const;

type Season = {
  name: string;
  // First and last night, as "YYYY-MM-DD".
  from: string;
  to: string;
  price: number;
  weekendPrice?: number | null;
};

type Photo = {
  imageId: string;
  room: (typeof PHOTO_ROOMS)[number];
  caption: LocalText;
};

export type Detail = {
  lang: string;
  title?: string;
  about?: string;
  // Private: guests see it after their booking is confirmed.
  address: string;
  rules: string[];
};

// Private, except for the two times.
type CheckInGuide = {
  enabled: boolean;
  wifiName: string;
  wifiPassword: string;
  // Empty means the general rules apply.
  checkInTime?: string | null;
  checkOutTime?: string | null;
  sendHoursBefore?: number | null;
};

const ApartmentsTable = mysqlTable(
  "apartments",
  {
    _id: primaryId(),
    // Exact position. Guests only get a rounded one before booking.
    longitude: double().notNull(),
    latitude: double().notNull(),
    // Size in square metres. The neighbourhood is "areaId".
    area: double().notNull(),
    areaId: idColumn(),
    guestCapacity: int().notNull(),
    baths: int().notNull(),
    bedrooms: int().notNull(),

    // Prices are in whole EGP per night.
    price: int().notNull(),
    weekendPrice: int(),
    // Days of the week whose night costs the weekend price: 5 = Friday, 6 = Saturday.
    weekendNights: json<number[]>()
      .notNull()
      .$defaultFn(() => [5, 6]),
    minStay: int().notNull().default(1),
    seasonalPrices: json<Season[]>()
      .notNull()
      .$defaultFn(() => []),

    // The first photo is the cover.
    photos: json<Photo[]>()
      .notNull()
      .$defaultFn(() => []),
    amenityIds: json<string[]>()
      .notNull()
      .$defaultFn(() => []),
    // One item for each language.
    details: json<Detail[]>()
      .notNull()
      .$defaultFn(() => []),
    checkInGuide: json<CheckInGuide>()
      .notNull()
      .$defaultFn(() => ({ enabled: true, wifiName: "", wifiPassword: "" })),

    visible: boolean().notNull().default(true),
    featured: boolean().notNull().default(false),
    guestFavourite: boolean().notNull().default(false),
    bookingsPaused: boolean().notNull().default(false),
    sortOrder: int().notNull().default(0),

    // Kept up to date by the reviews feature.
    ratingAverage: double().notNull().default(0),
    ratingCount: int().notNull().default(0),

    // Changes that staff saved without publishing. Guests never see them, and
    // only the fields that differ from the published apartment are here.
    draft: json<{
      changes: Record<string, unknown>;
      savedBy: string;
      savedAt: string;
    }>(),
    ...timestamps(),
  },
  (table) => [index("apartments_area").on(table.areaId)],
);

export type Apartment = typeof ApartmentsTable.$inferSelect;

export default ApartmentsTable;
