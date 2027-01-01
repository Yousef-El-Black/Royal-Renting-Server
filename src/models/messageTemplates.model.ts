import { mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { json, timestamps } from "../db/columns";
import { LocalText } from "../utils/locale";

// Only what was changed in the dashboard. The rest is in config/messages.ts.
const MessageTemplatesTable = mysqlTable("message_templates", {
  // The key of the message, such as "booking_confirmed".
  _id: varchar("id", { length: 50 }).primaryKey(),
  app: json<{ on?: boolean; title?: LocalText; body?: LocalText }>(),
  email: json<{ on?: boolean; subject?: LocalText; body?: LocalText }>(),
  ...timestamps(),
});

export type MessageTemplate = typeof MessageTemplatesTable.$inferSelect;

export default MessageTemplatesTable;
