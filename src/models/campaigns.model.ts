import { index, int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, moment, primaryId, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";
import { Opens } from "./notifications.model";

export const AUDIENCES = ["offers", "upcoming", "selected"] as const;

// A notification that staff write themselves.
const CampaignsTable = mysqlTable(
  "campaigns",
  {
    _id: primaryId(),
    title: json<LocalText>(),
    body: json<LocalText>(),
    audience: varchar({ length: 20, enum: AUDIENCES }).notNull(),
    guestIds: json<string[]>()
      .notNull()
      .$defaultFn(() => []),
    opens: json<Opens>()
      .notNull()
      .$defaultFn(() => ({ screen: "home" })),
    sendAt: moment().notNull(),
    status: varchar({
      length: 20,
      enum: ["scheduled", "sending", "sent", "cancelled"],
    })
      .notNull()
      .default("scheduled"),
    startedAt: moment(),
    sentCount: int().notNull().default(0),
    createdBy: varchar({ length: 100 }),
    ...timestamps(),
  },
  (table) => [index("campaigns_due").on(table.status, table.sendAt)],
);

export type Campaign = typeof CampaignsTable.$inferSelect;

export default CampaignsTable;
