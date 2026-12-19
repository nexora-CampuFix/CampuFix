import { z } from "zod";
import { RequestPriority, RequestStatus } from "@prisma/client";

export const REPORT_GRANULARITIES = ["day", "week"] as const;
export type ReportGranularity = (typeof REPORT_GRANULARITIES)[number];

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_DATETIME_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|[+-]\d{2}:\d{2})$/;

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const check = new Date(Date.UTC(year, month - 1, day));
  return (
    check.getUTCFullYear() === year &&
    check.getUTCMonth() === month - 1 &&
    check.getUTCDate() === day
  );
}

export function parseReportDateBound(
  raw: string,
  bound: "start" | "end"
): Date | null {
  const trimmed = raw.trim();

  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    if (!isValidCalendarDate(year, month, day)) {
      return null;
    }
    return bound === "start"
      ? new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0))
      : new Date(Date.UTC(year, month - 1, day, 23, 59, 59, 999));
  }

  const isoMatch = ISO_DATETIME_PATTERN.exec(trimmed);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    const hour = Number(isoMatch[4]);
    const minute = Number(isoMatch[5]);
    const second = Number(isoMatch[6]);
    if (
      !isValidCalendarDate(year, month, day) ||
      hour > 23 ||
      minute > 59 ||
      second > 59
    ) {
      return null;
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) {
      return null;
    }
    return parsed;
  }

  return null;
}

function makeMultiEnumFilter<T extends Record<string, string>>(enumObj: T) {
  return z
    .preprocess(
      (val) => {
        if (val === undefined) {
          return undefined;
        }
        if (typeof val === "string") {
          return val.split(",").map((part) => part.trim());
        }
        if (Array.isArray(val)) {
          return val.flatMap((item) =>
            typeof item === "string"
              ? item.split(",").map((part) => part.trim())
              : [item]
          );
        }
        return val;
      },
      z
        .array(z.nativeEnum(enumObj))
        .min(1)
        .transform((values) => Array.from(new Set(values)))
        .optional()
    )
    .optional();
}

export const adminReportsQuerySchema = z
  .object({
    startDate: z
      .string()
      .trim()
      .min(1, "startDate must be a valid ISO date (YYYY-MM-DD or ISO-8601 datetime)")
      .optional(),
    endDate: z
      .string()
      .trim()
      .min(1, "endDate must be a valid ISO date (YYYY-MM-DD or ISO-8601 datetime)")
      .optional(),
    status: makeMultiEnumFilter(RequestStatus),
    priority: makeMultiEnumFilter(RequestPriority),
    categoryId: z.string().uuid("categoryId must be a valid UUID").optional(),
    campusId: z.string().uuid("campusId must be a valid UUID").optional(),
    blockId: z.string().uuid("blockId must be a valid UUID").optional(),
    granularity: z.enum(REPORT_GRANULARITIES).default("day")
  })
  .superRefine((data, ctx) => {
    let parsedStart: Date | null = null;
    let parsedEnd: Date | null = null;

    if (data.startDate !== undefined) {
      parsedStart = parseReportDateBound(data.startDate, "start");
      if (!parsedStart) {
        ctx.addIssue({
          code: "custom",
          path: ["startDate"],
          message:
            "startDate must be a valid calendar date (YYYY-MM-DD) or ISO-8601 datetime with timezone"
        });
      }
    }

    if (data.endDate !== undefined) {
      parsedEnd = parseReportDateBound(data.endDate, "end");
      if (!parsedEnd) {
        ctx.addIssue({
          code: "custom",
          path: ["endDate"],
          message:
            "endDate must be a valid calendar date (YYYY-MM-DD) or ISO-8601 datetime with timezone"
        });
      }
    }

    if (parsedStart && parsedEnd && parsedStart.getTime() > parsedEnd.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["startDate"],
        message: "startDate must be on or before endDate"
      });
    }
  });

export type AdminReportsQuery = z.infer<typeof adminReportsQuerySchema>;
