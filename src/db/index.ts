import path from "path";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { config } from "../config";

// Connections open when they are needed, and again after the database restarts.
export const pool = mysql.createPool({
  ...config.database,
  charset: "utf8mb4",
  timezone: "Z",
  connectionLimit: 10,
  // Never lets a value that is an object become a part of the query.
  stringifyObjects: true,
});

export const db = drizzle({ client: pool, casing: "snake_case" });

export type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export type Connection = typeof db | Transaction;

const MIGRATIONS = path.join(__dirname, "../../drizzle");

// Creates the tables, or brings them up to date with this version of the code.
// The lock makes two copies of the server that start together take turns.
export const updateTables = async () => {
  const client = await pool.getConnection();
  const lock = `${config.database.database}:tables`.slice(-64);
  try {
    await client.query("SELECT GET_LOCK(?, 60)", [lock]);
    // For Arabic and emoji. Some hosts set it themselves and don't allow this.
    await client
      .query("ALTER DATABASE CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci")
      .catch((err) => console.warn("Kept the database's own alphabet:", err));
    await migrate(drizzle({ client }), { migrationsFolder: MIGRATIONS });
  } finally {
    await client.query("SELECT RELEASE_LOCK(?)", [lock]).catch(() => undefined);
    client.release();
  }
};

export const isConnected = async () => {
  try {
    // Fails until the tables exist, too.
    await db.execute(sql`select 1 from counters limit 1`);
    return true;
  } catch {
    return false;
  }
};

export const closeDatabase = () => pool.end();
