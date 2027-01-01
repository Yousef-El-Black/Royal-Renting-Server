import {
  Column,
  SQL,
  and,
  count as countRows,
  eq,
  getTableColumns,
  gte,
  inArray,
  isNull,
  lt,
  sql,
} from "drizzle-orm";
import { MySqlColumn, MySqlTable } from "drizzle-orm/mysql-core";
import { Connection, Transaction, db } from ".";

// Every table has its key in "_id".
type Table = MySqlTable & { _id: MySqlColumn };
export type Row<T extends Table> = T["$inferSelect"];
type NewRow<T extends Table> = T["$inferInsert"];

// { status: "confirmed" } is equal to, { status: ["a", "b"] } is one of, and
// { driverId: null } is empty.
type Equal<T extends Table> = {
  [K in keyof Row<T>]?: Row<T>[K] | readonly NonNullable<Row<T>[K]>[] | null;
};
type Condition<T extends Table> = Equal<T> | SQL | undefined;
// Several conditions in a list must all be true.
export type Where<T extends Table> = Condition<T> | Condition<T>[];

const toCondition = <T extends Table>(table: T, condition: Condition<T>) => {
  if (!condition || condition instanceof SQL) return condition;
  const columns = getTableColumns(table) as Record<string, Column>;
  return and(
    ...Object.entries(condition).map(([name, value]) => {
      // Skipping it would match every row, which is dangerous for a delete.
      if (value === undefined) throw new Error(`"${name}" has no value`);
      if (value === null) return isNull(columns[name]);
      if (Array.isArray(value)) return inArray(columns[name], value);
      return eq(columns[name], value);
    }),
  );
};

export const matching = <T extends Table>(table: T, where: Where<T>) =>
  and(
    ...(Array.isArray(where) ? where : [where]).map((condition) =>
      toCondition(table, condition),
    ),
  );

// The rows of one page, for the options of "find".
export const pageOf = (page: number, size: number) => ({
  limit: size,
  offset: (page - 1) * size,
});

// Leaves out the empty ids of a list.
export const filled = <V>(values: (V | null | undefined)[]) =>
  values.filter((value): value is V => value != null);

export const within = (
  column: Column | SQL.Aliased | SQL,
  { from, to }: { from: Date; to: Date },
) => and(gte(column as Column, from), lt(column as Column, to))!;

type Options = {
  orderBy?: (SQL | MySqlColumn)[];
  limit?: number;
  offset?: number;
};

export const find = async <T extends Table>(
  table: T,
  where?: Where<T>,
  { orderBy = [], limit, offset }: Options = {},
  on: Connection = db,
): Promise<Row<T>[]> => {
  const query = on
    .select()
    .from(table as MySqlTable)
    .where(matching(table, where))
    .orderBy(...orderBy)
    .$dynamic();
  if (limit !== undefined) query.limit(limit);
  if (offset) query.offset(offset);
  return query;
};

export const findOne = async <T extends Table>(
  table: T,
  where?: Where<T>,
  options: Omit<Options, "limit"> = {},
  on: Connection = db,
): Promise<Row<T> | null> =>
  (await find(table, where, { ...options, limit: 1 }, on))[0] ?? null;

export const findById = async <T extends Table>(
  table: T,
  _id: string | null | undefined,
  on: Connection = db,
): Promise<Row<T> | null> =>
  _id ? findOne(table, eq(table._id, _id), {}, on) : null;

export const exists = async <T extends Table>(table: T, where: Where<T>) => {
  const rows = await db
    .select({ _id: table._id })
    .from(table as MySqlTable)
    .where(matching(table, where))
    .limit(1);
  return rows.length > 0;
};

export const count = async <T extends Table>(table: T, where?: Where<T>) => {
  const [row] = await db
    .select({ total: countRows() })
    .from(table as MySqlTable)
    .where(matching(table, where));
  return row.total;
};

// How many rows there are for each value of the column.
export const countBy = async <T extends Table>(
  table: T,
  column: MySqlColumn,
  where?: Where<T>,
) => {
  const rows = await db
    .select({ value: column, total: countRows() })
    .from(table as MySqlTable)
    .where(matching(table, where))
    .groupBy(column);
  return new Map(rows.map(({ value, total }) => [String(value), total]));
};

const mysqlCode = (err: unknown) => {
  const { code, cause } = (err ?? {}) as {
    code?: string;
    cause?: { code?: string };
  };
  return cause?.code ?? code;
};

// The row breaks a unique index, so there is already one like it.
export const isDuplicate = (err: unknown) => mysqlCode(err) === "ER_DUP_ENTRY";

// MySQL can stop one of two changes that wait for each other. It undoes that
// one completely, so it is simply run again.
const retry = async <R>(work: () => Promise<R>, attempts = 5): Promise<R> => {
  try {
    return await work();
  } catch (err) {
    if (mysqlCode(err) !== "ER_LOCK_DEADLOCK" || attempts <= 1) throw err;
    return retry(work, attempts - 1);
  }
};

// All of "work" happens, or none of it.
export const transaction = <R>(work: (tx: Transaction) => Promise<R>) =>
  retry(() => db.transaction(work, { isolationLevel: "read committed" }));

export const create = async <T extends Table>(
  table: T,
  values: NewRow<T>,
  on: Connection = db,
): Promise<Row<T>> => {
  const makeId = table._id.defaultFn as (() => string) | undefined;
  const given = values as { _id?: string };
  const _id = given._id ?? makeId?.() ?? (table._id.default as string);
  await on.insert(table).values({ ...values, _id });
  return (await findById(table, _id, on))!;
};

// Changes every row that matches, and returns how many there were.
export const update = async <T extends Table>(
  table: T,
  where: Where<T>,
  changes: { [K in keyof Row<T>]?: Row<T>[K] | SQL },
  on: Connection = db,
) => {
  const run = () =>
    on
      .update(table)
      .set(changes as never)
      .where(matching(table, where));
  const [result] = on === db ? await retry(run) : await run();
  return result.affectedRows;
};

export const remove = async <T extends Table>(
  table: T,
  where: Where<T>,
  on: Connection = db,
) => {
  const run = () => on.delete(table).where(matching(table, where));
  const [result] = on === db ? await retry(run) : await run();
  return result.affectedRows;
};

// Adds the row, or changes the one that has the same key.
export const upsert = async <T extends Table>(
  table: T,
  values: NewRow<T>,
  changes: Partial<Row<T>>,
  on: Connection = db,
) => {
  await on
    .insert(table)
    .values(values)
    .onDuplicateKeyUpdate({
      set: Object.keys(changes).length
        ? (changes as never)
        : ({ _id: sql`${table._id}` } as never),
    });
};

// Reads a row so that nobody else can change it until the transaction ends.
export const lockOne = async <T extends Table>(
  tx: Transaction,
  table: T,
  where: Where<T>,
  orderBy: (SQL | MySqlColumn)[] = [],
): Promise<Row<T> | null> => {
  const [row] = await tx
    .select()
    .from(table as MySqlTable)
    .where(matching(table, where))
    .orderBy(...orderBy)
    .limit(1)
    .for("update");
  return (row as Row<T>) ?? null;
};

// Changes one row if it still matches "where", and returns it as it is now.
// The changes can depend on the row, and on other work in the transaction.
export const change = <T extends Table>(
  table: T,
  where: Where<T>,
  changes:
    | Partial<Row<T>>
    | ((
        row: Row<T>,
        tx: Transaction,
      ) => Partial<Row<T>> | Promise<Partial<Row<T>>>),
  orderBy?: (SQL | MySqlColumn)[],
): Promise<Row<T> | null> =>
  transaction(async (tx) => {
    const row = await lockOne(tx, table, where, orderBy);
    if (!row) return null;
    const { _id } = row as { _id: string };
    const next =
      typeof changes === "function" ? await changes(row, tx) : changes;
    if (Object.values(next).some((value) => value !== undefined)) {
      await tx
        .update(table)
        .set(next as never)
        .where(eq(table._id, _id));
    }
    return findById(table, _id, tx);
  });

const escapeLike = (text: string) => text.replace(/[\\%_]/g, "\\$&");

// Finds "text" anywhere in the column, in upper or lower case. Columns of
// "exactText" do compare the case.
export const contains = (column: Column | SQL | SQL.Aliased, text: string) =>
  sql`${column} like ${`%${escapeLike(text)}%`}`;

// The same, inside the given parts of a JSON column, such as "$.ar".
export const jsonContains = (column: Column, paths: string[], text: string) =>
  sql`json_search(lower(${column}), 'one', ${`%${escapeLike(text.toLowerCase())}%`}, null, ${sql.join(
    paths.map((path) => sql`${path}`),
    sql`, `,
  )}) is not null`;

// A JSON list that has this text as one of its items.
export const jsonIncludes = (column: Column, item: string) =>
  sql`json_contains(${column}, ${JSON.stringify(item)})`;

// Leaves out the empty columns of a row that is sent as it is.
export const withoutEmpty = <T extends object>(row: T) =>
  Object.fromEntries(
    Object.entries(row).filter(([, value]) => value !== null),
  ) as T;

// For adding to a JSON list in "update", when many rows change at once.
export const appended = (column: Column, item: unknown) =>
  sql`json_merge_preserve(${column}, ${JSON.stringify([item])})`;

export const jsonText = (column: Column, path: string) =>
  sql`json_unquote(json_extract(${column}, ${path}))`;
