import { eq, sql } from "drizzle-orm";
import { int, mysqlTable, varchar } from "drizzle-orm/mysql-core";
import { Transaction } from "../db";
import { transaction } from "../db/queries";

const CountersTable = mysqlTable("counters", {
  _id: varchar("id", { length: 50 }).primaryKey(),
  value: int().notNull().default(0),
});

const next = async (name: string, tx: Transaction) => {
  // Also locks the row, so two requests never read the same number.
  await tx
    .insert(CountersTable)
    .values({ _id: name, value: 1 })
    .onDuplicateKeyUpdate({ set: { value: sql`${CountersTable.value} + 1` } });
  const [counter] = await tx
    .select()
    .from(CountersTable)
    .where(eq(CountersTable._id, name));
  return 10_000 + counter.value;
};

export const nextNumber = (name: string, tx?: Transaction) =>
  tx ? next(name, tx) : transaction((own) => next(name, own));

export default CountersTable;
