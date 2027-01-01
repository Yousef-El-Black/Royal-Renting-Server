import {
  boolean,
  index,
  int,
  mysqlTable,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

// Each row is one real car, so it can have one rental at a time.
const CarsTable = mysqlTable(
  "cars",
  {
    _id: primaryId(),
    name: json<LocalText>(),
    // A short line such as "Luxury sedan".
    description: json<LocalText>(),
    color: json<LocalText>(),
    typeId: idColumn().notNull(),
    modelYear: int().notNull(),
    seats: int().notNull(),
    gearbox: varchar({ length: 10, enum: ["automatic", "manual"] })
      .notNull()
      .default("automatic"),
    airConditioning: boolean().notNull().default(true),
    // Private: guests see it shortly before pick-up.
    plate: varchar({ length: 20 }).notNull().default(""),

    // Whole EGP per day. An empty price means the service isn't offered.
    priceWithDriver: int(),
    priceSelfDrive: int(),
    // "Price includes": insurance, delivery, daily distance.
    includes: json<LocalText[]>()
      .notNull()
      .$defaultFn(() => []),

    // The first photo is the cover.
    photoIds: json<string[]>()
      .notNull()
      .$defaultFn(() => []),
    visible: boolean().notNull().default(true),
    sortOrder: int().notNull().default(0),
    ...timestamps(),
  },
  (table) => [index("cars_type").on(table.typeId)],
);

export type Car = typeof CarsTable.$inferSelect;

export default CarsTable;
