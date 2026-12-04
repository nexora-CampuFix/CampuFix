import { Request, Response, NextFunction } from "express";

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const { method } = req;
  // Strip the query string so tokens (e.g. invitation tokens) are never logged
  const originalUrl = req.originalUrl.split("?")[0] ?? "";

  // Avoid logging sensitive headers or payload
  res.on("finish", () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;
    // Log format: [METHOD] /path Status (duration ms)
    console.log(`[${method}] ${originalUrl} ${statusCode} - ${duration}ms`);
  });

  next();
}

