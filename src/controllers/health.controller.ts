import { Request, Response } from "express";
import mongoose from "mongoose";

// Health Controller (for hosting checks and connecting the dashboard)
export const getHealthController = async (_req: Request, res: Response) => {
  const connected =
    mongoose.connection.readyState === mongoose.ConnectionStates.connected;
  res
    .status(connected ? 200 : 503)
    .json({ database: connected ? "connected" : "unavailable" });
};
