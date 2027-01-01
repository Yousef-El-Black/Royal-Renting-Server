import {
  index,
  mysqlTable,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";
import { blob, idColumn, moment, primaryId, timestamps } from "../db/columns";

export const ID_TYPES = ["national_id", "passport"] as const;

const IdDocumentsTable = mysqlTable(
  "id_documents",
  {
    _id: primaryId(),
    guestId: idColumn().notNull(),
    type: varchar({ length: 20, enum: ID_TYPES }).notNull(),
    status: varchar({ length: 10, enum: ["pending", "accepted", "declined"] })
      .notNull()
      .default("pending"),
    declineReason: varchar({ length: 500 }),
    uploadedAt: moment().notNull(),
    decidedBy: varchar({ length: 100 }),
    decidedAt: moment(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex("id_documents_guest").on(table.guestId),
    index("id_documents_status").on(table.status, table.uploadedAt),
  ],
);

// The encrypted photos, apart from the rest so that lists never load them.
export const IdPhotosTable = mysqlTable(
  "id_photos",
  {
    _id: primaryId(),
    guestId: idColumn().notNull(),
    side: varchar({ length: 5, enum: ["front", "back"] }).notNull(),
    data: blob().notNull(),
  },
  (table) => [uniqueIndex("id_photos_guest").on(table.guestId, table.side)],
);

export type IdDocument = typeof IdDocumentsTable.$inferSelect;

export default IdDocumentsTable;
