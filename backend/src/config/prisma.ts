import { PrismaClient } from "@prisma/client";
import { env } from "./env.js";

declare global {
  // eslint-disable-next-line no-var
  var __prisma: PrismaClient | undefined;
}

export const prisma =
  global.__prisma ||
  new PrismaClient({
    log:
      env.NODE_ENV === "development"
        ? ["warn", "error"]
        : ["error"]
  });

if (env.NODE_ENV !== "production") {
  global.__prisma = prisma;
}

export interface DbConnectionCheckResult {
  ok: boolean;
  message: string;
  error?: string;
}

export async function checkDatabaseConnection(): Promise<DbConnectionCheckResult> {
  if (!env.DATABASE_URL) {
    return {
      ok: false,
      message: "DATABASE_URL is not configured"
    };
  }

  try {
    await prisma.$queryRaw`SELECT 1`;
    return {
      ok: true,
      message: "Database connection successful"
    };
  } catch (err: unknown) {
    const rawMessage = err instanceof Error ? err.message : String(err);
    // Sanitize any credentials from error output
    const sanitizedError = rawMessage.replace(/(:\/\/[\w.-]+:)[^@]+(@)/g, "$1*****$2");
    return {
      ok: false,
      message: "Database connection failed",
      error: sanitizedError
    };
  }
}

