import { z } from "zod";
import { Permission } from "../config/roles";

export type Method = "get" | "post" | "put" | "patch" | "delete";

export type Endpoint = {
  method: Method;
  // As in the routes, after /api: "/apartments/:id".
  path: string;
  title: string;
  // Who can call it: anyone, a guest, any staff member, or staff who have one
  // of these permissions.
  access: "public" | "guest" | "staff" | Permission[];
  description?: string;
  // What each part of the path is, when it isn't clear from its name.
  params?: Record<string, string>;
  query?: z.ZodType;
  body?: z.ZodType;
  // Photos make the body a form instead of JSON.
  files?: Record<
    string,
    { description: string; required?: boolean; many?: boolean }
  >;
  // Notes on fields of the query or body, by name.
  fields?: Record<string, string>;
  // A body, or the values of a query, that pass the schema.
  example?: Record<string, unknown>;
  // What comes back, in words.
  returns: string;
  status?: number;
  // Answers to expect besides the general ones.
  errors?: Record<number, string>;
  // The texts in the answer follow X-Locale.
  localized?: boolean;
};

export type Section = {
  name: string;
  description?: string;
  endpoints: Endpoint[];
};

// Stands for any id in the examples.
export const ID = "65f1c0ffee0000000000a001";
