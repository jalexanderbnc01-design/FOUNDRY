/**
 * Foundry Education Server — Sliding Window Rate Limiter
 * Guards endpoints against brute force attacks and denial-of-service attempts.
 */
import { Request, Response, NextFunction } from "express";

interface RateRecord {
  timestamps: number[];
}

let totalRateLimitBlocks = 0;

export function getRateLimitStats(): { blockedRequests: number } {
  return { blockedRequests: totalRateLimitBlocks };
}

export function createRateLimiter(options: { windowMs: number; max: number; message?: string }) {
  const store = new Map<string, RateRecord>();
  const { windowMs, max, message } = options;

  // Cleanup old entries periodically without keeping the Node event loop alive during CLI/tests
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, record] of store.entries()) {
      record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);
      if (record.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, windowMs * 2);
  if (typeof cleanupTimer.unref === "function") {
    cleanupTimer.unref();
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.ip || req.socket.remoteAddress || "unknown_ip";
    const now = Date.now();

    let record = store.get(key);
    if (!record) {
      record = { timestamps: [] };
      store.set(key, record);
    }

    record.timestamps = record.timestamps.filter((ts) => now - ts < windowMs);

    if (record.timestamps.length >= max) {
      totalRateLimitBlocks += 1;
      res.setHeader("Retry-After", Math.ceil(windowMs / 1000));
      return res.status(429).json({
        ok: false,
        error: message || "Too many requests. Please try again later.",
      });
    }

    record.timestamps.push(now);
    next();
  };
}
