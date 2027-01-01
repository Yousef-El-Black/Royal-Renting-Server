import { int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { exactText, json, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

export const TEXT_SECTIONS = [
  "welcome",
  "home",
  "apartment",
  "booking",
  "stays",
  "cars",
  "account",
  "errors",
  "buttons",
] as const;

// Every word in the app. The list itself comes from the app, by import.
const AppTextsTable = mysqlTable("app_texts", {
  // The key in the app's code, such as "booking.continue".
  _id: exactText("id", { length: 100 }).primaryKey(),
  section: varchar({ length: 20, enum: TEXT_SECTIONS }).notNull(),
  // Where it shows, as in "Book button" on the "Apartment page".
  name: varchar({ length: 100 }).notNull(),
  place: varchar({ length: 100 }).notNull().default(""),
  sortOrder: int().notNull().default(0),
  original: json<LocalText>(),
  published: json<LocalText>(),
  // Exists only while a change waits to be published.
  draft: json<LocalText>(),
  ...timestamps(),
});

export type AppText = typeof AppTextsTable.$inferSelect;

export default AppTextsTable;
