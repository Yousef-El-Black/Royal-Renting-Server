import { is } from "drizzle-orm";
import { MySqlTable } from "drizzle-orm/mysql-core";
import { readdirSync } from "node:fs";
import path from "node:path";
import { db } from "../src/db";
import { create } from "../src/db/queries";

const folder = path.join(__dirname, "../src/models");

// Empties every table, for the start of a test.
export const clearTables = async () => {
  for (const file of readdirSync(folder)) {
    const model = await import(path.join(folder, file));
    for (const table of Object.values(model)) {
      if (is(table, MySqlTable)) await db.delete(table);
    }
  }
};

type CreateArgs<T> = T extends unknown ? T : never;

export const createAll = async <T extends Parameters<typeof create>[0]>(
  table: T,
  rows: CreateArgs<T["$inferInsert"]>[],
) => {
  const saved: T["$inferSelect"][] = [];
  for (const row of rows) saved.push(await create(table, row));
  return saved;
};
