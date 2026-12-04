import { Request, Response, NextFunction } from "express";
import { AppError } from "./errorHandler.js";

export interface RateLimiterOptions {
  /** Window duration in milliseconds */
  windowMs: number;
  /** Maximum number of requests allowed per key within the window */
  maxRequests: number;
  /** Identifier prefix to isolate buckets across limiters */
  keyPrefix?: string;
  /** Custom error message */
  message?: string;
}

interface BucketEntry {
  count: number;
  resetAt: number;
}

const stores = new Map<string, Map<string, BucketEntry>>();
let globalRateLimitOverride: number | null = null;
const prefixRateLimitOverrides = new Map<string, number>();

/**
 * Allows tests to temporarily override maxRequests (optionally scoped to a keyPrefix,
 * or pass null to restore defaults).
 */
export function setRateLimitMaxOverride(
  maxRequests: number | null,
  keyPrefix?: string
): void {
  if (keyPrefix) {
    if (maxRequests === null) {
      prefixRateLimitOverrides.delete(keyPrefix);
    } else {
      prefixRateLimitOverrides.set(keyPrefix, maxRequests);
    }
    return;
  }

  globalRateLimitOverride = maxRequests;
  if (maxRequests === null) {
    prefixRateLimitOverrides.clear();
  }
}

/**
 * Clears all rate limiter counters (useful between tests).
 */
export function resetAllRateLimiters(): void {
  for (const store of stores.values()) {
    store.clear();
  }
}

function resolveClientKey(req: Request): string {
  if (req.userProfile?.id) {
    return `user:${req.userProfile.id}`;
  }
  if (req.app?.get("trust proxy")) {
    const forwarded = req.headers["x-forwarded-for"];
    if (typeof forwarded === "string" && forwarded.trim().length > 0) {
      return `ip:${forwarded.split(",")[0]!.trim()}`;
    }
  }
  return `ip:${req.ip || req.socket?.remoteAddress || "unknown"}`;
}

export function createRateLimiter(options: RateLimiterOptions) {
  const prefix = options.keyPrefix ?? "default";
  let store = stores.get(prefix);
  if (!store) {
    store = new Map<string, BucketEntry>();
    stores.set(prefix, store);
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const effectiveMax =
      prefixRateLimitOverrides.get(prefix) ??
      globalRateLimitOverride ??
      options.maxRequests;
    const key = resolveClientKey(req);

    let entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = {
        count: 0,
        resetAt: now + options.windowMs
      };
      store.set(key, entry);
    }

    entry.count += 1;

    const remaining = Math.max(0, effectiveMax - entry.count);
    const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

    res.setHeader("RateLimit-Limit", String(effectiveMax));
    res.setHeader("RateLimit-Remaining", String(remaining));
    res.setHeader("RateLimit-Reset", String(resetSeconds));

    if (entry.count > effectiveMax) {
      res.setHeader("Retry-After", String(resetSeconds));
      next(
        new AppError(
          options.message ?? "Too many requests, please try again later",
          429,
          "RATE_LIMIT_EXCEEDED"
        )
      );
      return;
    }

    next();
  };
}

/**
 * Rate limiter for authentication and account lifecycle endpoints.
 */
export const authRateLimiter = createRateLimiter({
  keyPrefix: "auth",
  windowMs: 60 * 1000,
  maxRequests: 30,
  message: "Too many authentication attempts, please try again later"
});

/**
 * General API rate limiter for v1 endpoints.
 */
export const apiRateLimiter = createRateLimiter({
  keyPrefix: "api",
  windowMs: 60 * 1000,
  maxRequests: 200
});

/**
 * Per-identity rate limiter for authenticated maintenance request endpoints.
 * Must be mounted after `authenticate` so `req.userProfile.id` is used as the bucket key.
 */
export const requestsRateLimiter = createRateLimiter({
  keyPrefix: "requests",
  windowMs: 60 * 1000,
  maxRequests: 60,
  message: "Too many maintenance request operations, please try again later"
});

