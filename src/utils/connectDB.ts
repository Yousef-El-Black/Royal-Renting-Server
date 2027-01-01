import mongoose from "mongoose";
import { config } from "../config";

const RETRY_MS = 5000;

// Mongoose reconnects by itself, but only after a first successful connection.
export const connectDB = async (): Promise<void> => {
  try {
    await mongoose.connect(config.dbUri);
    console.log("MongoDB connected successfully");
  } catch (err) {
    console.error("Error connecting to MongoDB, trying again soon:", err);
    setTimeout(connectDB, RETRY_MS);
  }
};
