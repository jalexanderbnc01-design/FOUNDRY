/**
 * Foundry Education Server — Error Handling Middleware
 * Ensures restricted, sanitized error responses in production without stack traces or sensitive leaks.
 */
import { Request, Response, NextFunction } from "express";
import { config } from "../config/index.js";

export function errorHandler(err: any, req: Request, res: Response, next: NextFunction) {
  console.error(`[Error] Unhandled error in ${req.method} ${req.originalUrl}:`, err);

  const status = err.status || err.statusCode || 500;
  const message =
    config.env === "production"
      ? "An unexpected internal server error occurred. Please contact your institution administrator."
      : err.message || "Internal Server Error";

  res.status(status).json({
    ok: false,
    error: message,
    timestamp: Date.now(),
  });
}
