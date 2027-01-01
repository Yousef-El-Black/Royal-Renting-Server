import { z } from "zod";

const ID = /^[0-9a-f]{24}$/i;

export const isId = (value: unknown): value is string =>
  typeof value === "string" && ID.test(value);

export const objectId = z.string().regex(ID, "Invalid id").toLowerCase();
