import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type { MaintenanceRequestPriority } from "../../requests/types";

export const reportStatuses = [
  "SUBMITTED", "UNDER_REVIEW", "APPROVED", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REJECTED", "CANCELLED",
] as const;
const reportPriorities: readonly MaintenanceRequestPriority[] = ["LOW", "MEDIUM", "HIGH"];
export type ReportStatus = (typeof reportStatuses)[number];
export type ReportGranularity = "day" | "week";

export interface AdminReportFilters {
  startDate: string;
  endDate: string;
  statuses: ReportStatus[];
  priorities: MaintenanceRequestPriority[];
  categoryId: string;
  campusId: string;
  blockId: string;
  granularity: ReportGranularity;
}

export interface AdminReport {
  generatedAt: string;
  appliedFilters: {
    startDate: string | null;
    endDate: string | null;
    statuses: ReportStatus[];
    priorities: MaintenanceRequestPriority[];
    categoryId: string | null;
    categoryName: string | null;
    campusId: string | null;
    campusName: string | null;
    blockId: string | null;
    blockName: string | null;
    granularity: ReportGranularity;
  };
  total: number;
  resolutionSummary: { resolved: number; unresolved: number; rejected: number; cancelled: number };
  byStatus: Record<ReportStatus, number>;
  byCategory: Array<{ categoryId: string; categoryName: string; isActive: boolean; count: number }>;
  byPriority: Record<MaintenanceRequestPriority, number> & { unassigned: number };
  byLocation: Array<{
    campusId: string; campusName: string; campusCode: string; isActive: boolean; count: number;
    buildings: Array<{ blockId: string | null; blockName: string | null; isActive: boolean | null; count: number }>;
  }>;
  activity: {
    granularity: ReportGranularity;
    series: Array<{
      bucketStart: string;
      bucketEnd: string;
      submittedCount: number;
      lifecycleEvents: Record<ReportStatus, number>;
      totalLifecycleEvents: number;
    }>;
  };
}

export class AdminReportsApiError extends Error {
  readonly status?: number;
  readonly code?: string;

  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = "AdminReportsApiError";
    this.status = status;
    this.code = code;
  }
}

function getApiBaseUrl(): string {
  return import.meta.env.DEV ? "" : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

function isCountRecord(value: unknown, keys: readonly string[]): boolean {
  return isRecord(value) && keys.every((key) => typeof value[key] === "number" && Number.isInteger(value[key]) && Number(value[key]) >= 0);
}

function isNonNegativeInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isReportCategory(value: unknown): boolean {
  return isRecord(value) && typeof value.categoryId === "string" && typeof value.categoryName === "string" && typeof value.isActive === "boolean" && isNonNegativeInteger(value.count);
}

function isReportLocation(value: unknown): boolean {
  return isRecord(value) && typeof value.campusId === "string" && typeof value.campusName === "string" && typeof value.campusCode === "string" && typeof value.isActive === "boolean" && isNonNegativeInteger(value.count) && Array.isArray(value.buildings) && value.buildings.every((building) => isRecord(building) && (typeof building.blockId === "string" || building.blockId === null) && (typeof building.blockName === "string" || building.blockName === null) && (typeof building.isActive === "boolean" || building.isActive === null) && isNonNegativeInteger(building.count));
}

function isActivityBucket(value: unknown): boolean {
  return isRecord(value) && typeof value.bucketStart === "string" && typeof value.bucketEnd === "string" && isNonNegativeInteger(value.submittedCount) && isCountRecord(value.lifecycleEvents, reportStatuses) && isNonNegativeInteger(value.totalLifecycleEvents);
}

function isReport(value: unknown): value is AdminReport {
  if (!isRecord(value) || !isRecord(value.resolutionSummary) || !isRecord(value.byPriority) || !isRecord(value.byStatus) || !isRecord(value.activity) || !isRecord(value.appliedFilters)) return false;
  if (!isCountRecord(value.resolutionSummary, ["resolved", "unresolved", "rejected", "cancelled"]) || !isCountRecord(value.byPriority, ["LOW", "MEDIUM", "HIGH", "unassigned"]) || !isCountRecord(value.byStatus, reportStatuses)) return false;
  if (!Array.isArray(value.byCategory) || !value.byCategory.every(isReportCategory) || !Array.isArray(value.byLocation) || !value.byLocation.every(isReportLocation) || !Array.isArray(value.activity.series) || !value.activity.series.every(isActivityBucket)) return false;
  const applied = value.appliedFilters;
  return typeof value.generatedAt === "string" && isNonNegativeInteger(value.total) && Array.isArray(applied.statuses) && applied.statuses.every((status) => reportStatuses.includes(status as ReportStatus)) && Array.isArray(applied.priorities) && applied.priorities.every((priority) => reportPriorities.includes(priority as MaintenanceRequestPriority)) && (applied.granularity === "day" || applied.granularity === "week") && (value.activity.granularity === "day" || value.activity.granularity === "week");
}

export async function getAdminReport(token: string, filters: AdminReportFilters, signal?: AbortSignal): Promise<AdminReport> {
  const params = new URLSearchParams();
  if (filters.startDate) params.set("startDate", filters.startDate);
  if (filters.endDate) params.set("endDate", filters.endDate);
  filters.statuses.forEach((status) => params.append("status", status));
  filters.priorities.forEach((priority) => params.append("priority", priority));
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  if (filters.campusId) params.set("campusId", filters.campusId);
  if (filters.blockId) params.set("blockId", filters.blockId);
  params.set("granularity", filters.granularity);
  const response = await fetch(`${getApiBaseUrl()}/api/v1/admin/reports?${params}`, {
    headers: { Authorization: `Bearer ${token}` }, signal,
  });
  let payload: unknown;
  try { payload = await response.json(); } catch {
    throw new AdminReportsApiError(response.ok ? "The reports service returned an invalid response." : `The report request failed (${response.status}).`, response.status);
  }
  if (!response.ok) {
    const code = isRecord(payload) && isRecord(payload.error) && typeof payload.error.code === "string" ? payload.error.code : undefined;
    throw new AdminReportsApiError(getApiErrorMessage(payload, `The report request failed (${response.status}).`), response.status, code);
  }
  if (!isRecord(payload) || !isRecord(payload.data) || !isReport(payload.data.report)) throw new AdminReportsApiError("The reports service returned an invalid response.");
  return payload.data.report;
}
