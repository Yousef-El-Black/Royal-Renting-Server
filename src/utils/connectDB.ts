import { updateTables } from "../db";
import { importFromMongo } from "./mongoImport";

const RETRY_MS = 5000;

// The server answers while the database is away, and recovers by itself.
export const connectDB = async (): Promise<void> => {
  try {
    await updateTables();
    console.log("MySQL connected successfully");
  } catch (err) {
    console.error("Error connecting to MySQL, trying again soon:", err);
    setTimeout(connectDB, RETRY_MS);
    return;
  }
  await importFromMongo().catch((err) =>
    console.error("Failed to copy the old MongoDB data:", err),
  );
};
