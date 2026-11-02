import { Request, Response, NextFunction } from "express";

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  const { method, originalUrl } = req;

  // Avoid logging sensitive headers or payload
  res.on("finish", () => {
    const duration = Date.now() - start;
    const statusCode = res.statusCode;
    // Log format: [METHOD] /path Status (duration ms)
    console.log(`[${method}] ${originalUrl} ${statusCode} - ${duration}ms`);
  });

  next();
}

