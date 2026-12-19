import { Request, Response, NextFunction } from "express";
import { adminReportsQuerySchema } from "./admin-reports.schema.js";
import { getAdminMaintenanceReport } from "./admin-reports.service.js";

export async function handleGetAdminReports(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = adminReportsQuerySchema.parse(req.query);
    const report = await getAdminMaintenanceReport(query);
    res.status(200).json({
      data: {
        report
      }
    });
  } catch (err) {
    next(err);
  }
}
