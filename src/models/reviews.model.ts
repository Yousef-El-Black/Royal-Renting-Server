import {
  index,
  int,
  mysqlTable,
  text,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { idColumn, json, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

// "What did you like?" in the app.
export const LIKED = [
  "cleanliness",
  "location",
  "quietness",
  "communication",
  "appliances",
] as const;

const ReviewsTable = mysqlTable(
  "reviews",
  {
    _id: primaryId(),
    // One review for each stay.
    bookingId: idColumn().notNull(),
    apartmentId: idColumn().notNull(),
    guestId: idColumn().notNull(),
    guestName: varchar({ length: 100 }).notNull(),
    apartmentTitle: json<LocalText>(),
    // From 1 to 5.
    rating: int().notNull(),
    liked: json<(typeof LIKED)[number][]>()
      .notNull()
      .$defaultFn(() => []),
    text: text().notNull().default(""),
    photoIds: json<string[]>()
      .notNull()
      .$defaultFn(() => []),
    status: varchar({ length: 10, enum: ["pending", "published", "hidden"] })
      .notNull()
      .default("pending"),
    reply: text().notNull().default(""),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("reviews_booking").on(table.bookingId),
    index("reviews_apartment").on(table.apartmentId, table.status),
    index("reviews_guest").on(table.guestId),
    index("reviews_status").on(table.status, table._id),
  ],
);

export type Review = typeof ReviewsTable.$inferSelect;

export default ReviewsTable;
