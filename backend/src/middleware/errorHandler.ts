import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";

export class AppError extends Error {
  public statusCode: number;
  public code: string;

  constructor(message: string, statusCode = 400, code = "BAD_REQUEST") {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.code = code;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export function notFoundHandler(req: Request, res: Response): void {
  res.status(404).json({
    error: {
      code: "NOT_FOUND",
      message: `Cannot ${req.method} ${req.originalUrl}`
    }
  });
}

const SENSITIVE_KEY_PATTERN =
  /password|token|secret|authorization|cookie|api[-_]?key|service_role|credential/i;

function redactString(value: string): string {
  return value
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/g, "[REDACTED_JWT]");
}

export function redactSensitiveErrorData(input: unknown, depth = 0): unknown {
  if (depth > 4) {
    return "[TRUNCATED]";
  }
  if (typeof input === "string") {
    return redactString(input);
  }
  if (input instanceof Error) {
    const safeObj: Record<string, unknown> = {
      name: input.name,
      message: redactString(input.message)
    };
    for (const key of Object.keys(input)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        safeObj[key] = "[REDACTED]";
      } else {
        safeObj[key] = redactSensitiveErrorData(
          (input as unknown as Record<string, unknown>)[key],
          depth + 1
        );
      }
    }
    return safeObj;
  }
  if (Array.isArray(input)) {
    return input.map((item) => redactSensitiveErrorData(item, depth + 1));
  }
  if (input && typeof input === "object") {
    const output: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input)) {
      output[key] = SENSITIVE_KEY_PATTERN.test(key)
        ? "[REDACTED]"
        : redactSensitiveErrorData(value, depth + 1);
    }
    return output;
  }
  return input;
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message
      }
    });
    return;
  }

  if (err instanceof ZodError) {
    const fields: Record<string, string[]> = {};
    for (const issue of err.issues) {
      const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
      if (!fields[key]) {
        fields[key] = [];
      }
      fields[key].push(issue.message);
    }

    res.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", "),
        fields
      }
    });
    return;
  }

  // Handle express JSON body parsing errors
  if (err instanceof SyntaxError && "status" in err && err.status === 400) {
    res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Malformed JSON in request body"
      }
    });
    return;
  }

  // Fallback for unhandled unexpected errors without leaking internal stack trace or secrets
  console.error("Unhandled error:", redactSensitiveErrorData(err));
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred"
    }
  });
}

