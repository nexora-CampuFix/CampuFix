import express, { Express } from "express";
import cors from "cors";
import { env } from "./config/env.js";
import { requestLogger } from "./middleware/requestLogger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter, usersRouter } from "./modules/auth/auth.routes.js";
import { adminInvitationsRouter } from "./modules/invitations/invitation.routes.js";

export function createApp(): Express {
  const app = express();

  // Basic request logging
  app.use(requestLogger);

  // CORS configuration
  app.use(
    cors({
      origin: env.CORS_ORIGIN,
      credentials: true
    })
  );

  // Body parsing
  app.use(express.json());

  // Health check routes
  app.use("/api/health", healthRouter);
  app.use("/api/v1/health", healthRouter);

  // Auth and User profile routes
  app.use("/api/v1/auth", authRouter);
  app.use("/api/v1/users", usersRouter);

  // Admin-only account lifecycle (technician invitations)
  app.use("/api/v1/admin/invitations", adminInvitationsRouter);

  // 404 handler for undefined routes
  app.use(notFoundHandler);

  // Centralized error handling
  app.use(errorHandler);

  return app;
}

