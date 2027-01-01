import {
  boolean,
  int,
  mysqlTable,
  text,
  varchar,
} from "drizzle-orm/mysql-core";
import { primaryId } from "../db/columns";

// The older welcome screens, from before they had drafts in "Content".
const OnboardingTable = mysqlTable("onboarding", {
  _id: primaryId(),
  lang: varchar({ length: 20 }).notNull().default("en"),
  image: text(),
  title: text(),
  desc: text("description"),
  visible: boolean().notNull().default(true),
  sortOrder: int().notNull().default(0),
});

export default OnboardingTable;
