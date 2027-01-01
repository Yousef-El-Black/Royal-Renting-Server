import { Request, Response } from "express";
import { isConnected } from "../db";

// Health Controller (for hosting checks and connecting the dashboard)
export const getHealthController = async (_req: Request, res: Response) => {
  const connected = await isConnected();
  res
    .status(connected ? 200 : 503)
    .json({ database: connected ? "connected" : "unavailable" });
};
