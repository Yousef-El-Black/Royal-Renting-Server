import { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";
import { HttpError } from "../utils/httpError";

export const notFound: RequestHandler = (_req, res) => {
  res.status(404).json({ message: "Not found" });
};

export const errorHandler: ErrorRequestHandler = (err, _req, res, next) => {
  if (res.headersSent) return next(err);
  if (err instanceof HttpError) {
    res.status(err.status).json({ message: err.message, ...err.details });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      message: "Please check the highlighted fields",
      errors: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }
  // Errors raised by express.json(), such as malformed JSON.
  if (err?.expose && err.status >= 400 && err.status < 500) {
    res.status(err.status).json({ message: "Invalid request body" });
    return;
  }
  console.error("Unexpected error:", err);
  res.status(500).json({ message: "Something went wrong" });
};
