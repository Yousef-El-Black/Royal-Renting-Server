import { updateTables } from "../db";

const RETRY_MS = 5000;

// The server answers while the database is away, and recovers by itself.
export const connectDB = async (): Promise<void> => {
  try {
    await updateTables();
    console.log("MySQL connected successfully");
  } catch (err) {
    console.error("Error connecting to MySQL, trying again soon:", err);
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    return connectDB();
  }
};
