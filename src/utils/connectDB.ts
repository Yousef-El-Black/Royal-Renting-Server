import mongoose from "mongoose";
import { config } from "../config";

export const connectDB = async (): Promise<void> => {
  try {
    await mongoose.connect(config.dbUri).then(() => {
      console.log("MongoDB connected successfully");
    });
  } catch (err) {
    console.error("Error connecting to MongoDB:", err);
  }
};
