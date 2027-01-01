import { mysqlTable } from "drizzle-orm/mysql-core";
import { blob, createdAt, primaryId } from "../db/columns";

// Every uploaded photo, as WebP. utils/images.ts is the only user of it.
const ImagesTable = mysqlTable("images", {
  _id: primaryId(),
  data: blob().notNull(),
  createdAt: createdAt(),
});

export default ImagesTable;
