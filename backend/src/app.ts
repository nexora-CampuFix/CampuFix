import express, { Express, Request, Response, NextFunction } from "express";
import cors from "cors";
import { env, parseCorsAllowlist } from "./config/env.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { apiRateLimiter, authRateLimiter } from "./middleware/rateLimiter.js";
import { AppError, errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./modules/auth/auth.routes.js";
import { handleGoogleSync } from "./modules/auth/auth.controller.js";
import { usersRouter } from "./modules/users/user.routes.js";
import { adminInvitationsRouter } from "./modules/invitations/invitation.routes.js";
import { adminAuditRouter } from "./modules/audit/audit.routes.js";
import { adminDashboardRouter } from "./modules/admin/admin-dashboard.routes.js";
import { adminReportsRouter } from "./modules/admin/admin-reports.routes.js";
import { maintenanceRequestsRouter } from "./modules/maintenance-requests/maintenance-request.routes.js";
import {
  blocksRouter,
  campusesRouter,
  categoriesRouter,
  floorsRouter,
  locationsRouter,
  roomsRouter
} from "./modules/reference-data/reference-data.routes.js";

export function createApp(): Express {
  const app = express();
  app.disable("x-powered-by");

  // Basic security headers (least-privilege defaults)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    next();
  });

  // Basic request logging
  app.use(requestLogger);

  // Strict CORS allowlist configuration
  const allowedOrigins = new Set(parseCorsAllowlist(env.CORS_ORIGIN));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        const normalized = origin.trim().replace(/\/+$/, "");
        if (allowedOrigins.has(normalized)) {
          callback(null, true);
          return;
        }
        callback(new AppError("Origin not allowed by CORS policy", 403, "CORS_ORIGIN_DENIED"));
      },
      credentials: true
    })
  );

  // Body parsing with explicit size limit (attachment upload/replace routes use route-level JSON limits)
  const standardJsonParser = express.json({ limit: "100kb" });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.path.includes("/attachments")) {
      next();
      return;
    }
    standardJsonParser(req, res, next);
  });

  // Health check routes
  app.use("/api/health", healthRouter);
  app.use("/api/v1/health", healthRouter);

  // Apply general API rate limiter to v1 routes
  app.use("/api/v1", apiRateLimiter);

  // Auth and User profile routes
  app.post("/api/auth/google-sync", apiRateLimiter, authRateLimiter, handleGoogleSync);
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/users", usersRouter);

  // Admin-only account lifecycle, dashboard, reports & audit routes
  app.use("/api/v1/admin/invitations", adminInvitationsRouter);
  app.use("/api/v1/admin/users", usersRouter);
  app.use("/api/v1/admin/audit-logs", adminAuditRouter);
  app.use("/api/v1/admin/dashboard", adminDashboardRouter);
  app.use("/api/v1/admin/reports", adminReportsRouter);

  // Reference data routes (campuses, blocks, floors, rooms, categories, location validation)
  app.use("/api/v1/campuses", campusesRouter);
  app.use("/api/v1/blocks", blocksRouter);
  app.use("/api/v1/floors", floorsRouter);
  app.use("/api/v1/rooms", roomsRouter);
  app.use("/api/v1/categories", categoriesRouter);
  app.use("/api/v1/locations", locationsRouter);

  // Admin route aliases for reference data management
  app.use("/api/v1/admin/campuses", campusesRouter);
  app.use("/api/v1/admin/blocks", blocksRouter);
  app.use("/api/v1/admin/floors", floorsRouter);
  app.use("/api/v1/admin/rooms", roomsRouter);
  app.use("/api/v1/admin/categories", categoriesRouter);

  // Maintenance request routes (ownership, assignment, and role-specific DTOs)
  app.use("/api/v1/requests", maintenanceRequestsRouter);

  // 404 handler for undefined routes
  app.use(notFoundHandler);

  // Centralized error handling
  app.use(errorHandler);

  return app;
}
