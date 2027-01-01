import { randomBytes } from "node:crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll } from "vitest";

// Each test file gets a database of its own, so that the files can run at the
// same time. It must be set before anything reads the configuration.
const name = `royal_renting_test_${randomBytes(6).toString("hex")}`;
process.env.DB_NAME = name;

const onServer = async (query: string) => {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST || "127.0.0.1",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "",
  });
  await connection.query(query);
  await connection.end();
};

beforeAll(async () => {
  await onServer(`CREATE DATABASE ${name}`);
  const { updateTables } = await import("../src/db");
  await updateTables();
});

afterAll(async () => {
  const { closeDatabase } = await import("../src/db");
  await closeDatabase();
  await onServer(`DROP DATABASE ${name}`);
});
