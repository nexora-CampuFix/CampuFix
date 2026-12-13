import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
  MaintenanceRequestStatus,
} from "../types";

export const MAX_CANCELLATION_NOTE_LENGTH = 500;

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

const REQUEST_STATUS_SET = new Set<string>([
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
  "REJECTED",
  "CANCELLED",
]);

function isRequestStatus(value: unknown): value is MaintenanceRequestStatus {
  return typeof value === "string" && REQUEST_STATUS_SET.has(value);
}

function isValidMaintenanceRequest(
  request: unknown,
): request is MaintenanceRequest {
  return (
    isRecord(request) &&
    typeof request.id === "string" &&
    typeof request.requestNumber === "string" &&
    typeof request.title === "string" &&
    typeof request.description === "string" &&
    isRequestStatus(request.status) &&
    typeof request.createdAt === "string" &&
    (request.requesterId === undefined || typeof request.requesterId === "string") &&
    isRecord(request.category) &&
    typeof request.category.name === "string" &&
    isRecord(request.campus) &&
    typeof request.campus.name === "string"
  );
}

async function parseApiJson(
  response: Response,
  failureLabel: string,
): Promise<unknown> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`${failureLabel} (${response.status}).`);
    }
    throw new Error("The request service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `${failureLabel} (${response.status}).`),
    );
  }

  return payload;
}

async function requestSingleMaintenanceRequest(
  url: string,
  init: RequestInit,
  failureLabel: string,
): Promise<MaintenanceRequest> {
  const response = await fetch(url, init);
  const payload = await parseApiJson(response, failureLabel);

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !isValidMaintenanceRequest(payload.data.request)
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  return payload.data.request;
}

export async function listMaintenanceRequests(
  accessToken: string,
  page: number,
  limit: number,
  signal?: AbortSignal,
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
      signal,
    },
  );
  const payload = await parseApiJson(response, "The request list failed");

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

export function getMaintenanceRequest(
  accessToken: string,
  requestId: string,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    "The request detail failed",
  );
}

export async function cancelMaintenanceRequest(
  accessToken: string,
  requestId: string,
  note?: string | null,
): Promise<MaintenanceRequest> {
  const trimmedNote = typeof note === "string" ? note.trim() : "";
  if (trimmedNote.length > MAX_CANCELLATION_NOTE_LENGTH) {
    throw new Error(
      `Cancellation note cannot exceed ${MAX_CANCELLATION_NOTE_LENGTH} characters.`,
    );
  }

  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/cancel`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        note: trimmedNote.length > 0 ? trimmedNote : null,
      }),
    },
    "The request cancellation failed",
  );
}
