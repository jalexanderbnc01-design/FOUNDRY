/**
 * Foundry Education Server — Request Validation Middleware
 * Validates request schemas and sanitizes input data.
 */
import { Request, Response, NextFunction } from "express";

export function validateBody(requiredFields: string[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.body || typeof req.body !== "object") {
      return res.status(400).json({
        ok: false,
        error: "Invalid request payload. Expected JSON object.",
      });
    }

    const missing = requiredFields.filter((field) => req.body[field] === undefined || req.body[field] === null || req.body[field] === "");
    if (missing.length > 0) {
      return res.status(400).json({
        ok: false,
        error: `Missing required fields: ${missing.join(", ")}`,
      });
    }

    next();
  };
}
