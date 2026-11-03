import { Request, Response, NextFunction } from "express";
import { listAuditLogsQuerySchema } from "./audit.schema.js";
import { listAuditLogs } from "./audit.service.js";

export async function handleListAuditLogs(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listAuditLogsQuerySchema.parse(req.query);
    const result = await listAuditLogs(query);
    res.status(200).json({
      data: {
        auditLogs: result.auditLogs
      },
      meta: result.meta
    });
  } catch (err) {
    next(err);
  }
}

