import { updateTables } from "../db";
import { deleteMongo } from "./mongoImport";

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
  await deleteMongo().catch((err) =>
    console.error("Failed to delete the old MongoDB database:", err),
  );
};
