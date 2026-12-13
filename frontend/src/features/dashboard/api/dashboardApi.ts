import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type { MaintenanceRequestStatus } from "../../requests/types";

const requestStatuses: readonly MaintenanceRequestStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
  "CANCELLED",
  "CLOSED",
];

export interface AdminDashboardOverview {
  total: number;
  counts: Record<MaintenanceRequestStatus, number>;
}

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

export async function getAdminDashboardOverview(
  accessToken: string,
): Promise<AdminDashboardOverview> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/admin/dashboard/overview`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`The administrator dashboard failed (${response.status}).`);
    }
    throw new Error("The dashboard service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `The administrator dashboard failed (${response.status}).`),
    );
  }

  if (!isRecord(payload) || !isRecord(payload.data) || !isRecord(payload.data.overview)) {
    throw new Error("The dashboard service returned an invalid response.");
  }

  const overview = payload.data.overview;
  if (
    typeof overview.total !== "number" ||
    !Number.isInteger(overview.total) ||
    overview.total < 0 ||
    !isRecord(overview.counts)
  ) {
    throw new Error("The dashboard service returned an invalid response.");
  }

  const counts = {} as Record<MaintenanceRequestStatus, number>;
  for (const status of requestStatuses) {
    const count = overview.counts[status];
    if (typeof count !== "number" || !Number.isInteger(count) || count < 0) {
      throw new Error("The dashboard service returned an invalid response.");
    }
    counts[status] = count;
  }

  return { total: overview.total, counts };
}
