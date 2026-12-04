import { Router, Request, Response } from "express";
import { checkDatabaseConnection } from "../config/prisma.js";

export const healthRouter = Router();

healthRouter.get("/", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    success: true,
    message: "CampuFix Backend is running!",
    timestamp: new Date().toISOString(),
    service: "campufix-api",
    data: {
      status: "ok",
      uptime: process.uptime()
    }
  });
});

healthRouter.get("/db", async (_req: Request, res: Response) => {
  const dbStatus = await checkDatabaseConnection();
  if (!dbStatus.ok) {
    res.status(503).json({
      status: "degraded",
      success: false,
      message: dbStatus.message,
      data: {
        database: "disconnected",
        ...(dbStatus.error ? { detail: dbStatus.error } : {})
      }
    });
    return;
  }

  res.status(200).json({
    status: "ok",
    success: true,
    message: dbStatus.message,
    data: {
      database: "connected"
    }
  });
});
