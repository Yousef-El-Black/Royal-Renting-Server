import { Types } from "mongoose";
import { z } from "zod";

export const objectId = z
  .string()
  .regex(/^[0-9a-f]{24}$/i, "Invalid id")
  .transform((value) => new Types.ObjectId(value));
