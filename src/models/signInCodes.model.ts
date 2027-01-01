import { index, int, mysqlTable } from "drizzle-orm/mysql-core";
import { exactText, moment } from "../db/columns";

// One row per account, which is locked to enforce the resend and daily limits.
const SignInCodesTable = mysqlTable(
  "sign_in_codes",
  {
    // Such as "guest:name@email.com".
    _id: exactText("id", { length: 262 }).primaryKey(),
    codeHash: exactText({ length: 64 }).notNull(),
    expiresAt: moment().notNull(),
    attempts: int().notNull().default(0),
    lastSentAt: moment().notNull(),
    sentCount: int().notNull().default(0),
    windowStartedAt: moment().notNull(),
  },
  (table) => [index("sign_in_codes_window").on(table.windowStartedAt)],
);

export default SignInCodesTable;
