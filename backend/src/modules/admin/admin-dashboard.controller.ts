import { Request, Response, NextFunction } from "express";
import { getAdminDashboardOverview } from "./admin-dashboard.service.js";

export async function handleGetAdminDashboardOverview(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const overview = await getAdminDashboardOverview();
    res.status(200).json({
      data: {
        overview
      }
    });
  } catch (err) {
    next(err);
  }
}
