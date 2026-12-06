import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
  MaintenanceRequestStatus,
} from "../types";

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

function isRequestStatus(value: unknown): value is MaintenanceRequestStatus {
  return [
    "SUBMITTED",
    "UNDER_REVIEW",
    "APPROVED",
    "ASSIGNED",
    "IN_PROGRESS",
    "RESOLVED",
    "CLOSED",
    "REJECTED",
    "CANCELLED",
  ].includes(typeof value === "string" ? value : "");
}

export async function listMaintenanceRequests(
  accessToken: string,
  page: number,
  limit: number,
): Promise<{ requests: MaintenanceRequest[]; meta: MaintenanceRequestListMeta }> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/requests?${params.toString()}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`The request list failed (${response.status}).`);
    }
    throw new Error("The request service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `The request list failed (${response.status}).`),
    );
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data.requests) ||
    !isRecord(payload.meta)
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  const requests = payload.data.requests;
  for (const request of requests) {
    if (
      !isRecord(request) ||
      typeof request.id !== "string" ||
      typeof request.requestNumber !== "string" ||
      typeof request.title !== "string" ||
      !isRequestStatus(request.status) ||
      typeof request.createdAt !== "string" ||
      !isRecord(request.category) ||
      typeof request.category.name !== "string" ||
      !isRecord(request.campus) ||
      typeof request.campus.name !== "string"
    ) {
      throw new Error("The request service returned an invalid response.");
    }
  }

  const meta = payload.meta;
  if (
    typeof meta.page !== "number" ||
    typeof meta.limit !== "number" ||
    typeof meta.total !== "number" ||
    typeof meta.totalPages !== "number"
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  return {
    requests: requests as MaintenanceRequest[],
    meta: {
      page: meta.page,
      limit: meta.limit,
      total: meta.total,
      totalPages: meta.totalPages,
    },
  };
}

export async function getMaintenanceRequest(
  accessToken: string,
  requestId: string,
): Promise<MaintenanceRequest> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  );

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`The request detail failed (${response.status}).`);
    }
    throw new Error("The request service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `The request detail failed (${response.status}).`),
    );
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !isRecord(payload.data.request)
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  const request = payload.data.request;
  if (
    typeof request.id !== "string" ||
    typeof request.requestNumber !== "string" ||
    typeof request.title !== "string" ||
    typeof request.description !== "string" ||
    !isRequestStatus(request.status) ||
    typeof request.createdAt !== "string" ||
    !isRecord(request.category) ||
    typeof request.category.name !== "string" ||
    !isRecord(request.campus) ||
    typeof request.campus.name !== "string"
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  return request as unknown as MaintenanceRequest;
}
