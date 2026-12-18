import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type {
  AssignmentHistory,
  AttachmentSummary,
  HistoryActorSummary,
  MaintenanceRequest,
  MaintenanceRequestListMeta,
  MaintenanceRequestPriority,
  MaintenanceRequestListQuery,
  MaintenanceRequestStatus,
  StatusHistory,
  TechnicianSummary,
} from "../types";

export const MAX_CANCELLATION_NOTE_LENGTH = 500;

export class RequestApiError extends Error {
  readonly status?: number;
  readonly code?: string;

  constructor(
    message: string,
    options?: { status?: number; code?: string },
  ) {
    super(message);
    this.name = "RequestApiError";
    this.status = options?.status;
    this.code = options?.code;
  }
}

export const SUPPORTED_IMAGE_MIME_TYPES = new Set<string>([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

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

const REQUEST_PRIORITY_SET = new Set<string>(["LOW", "MEDIUM", "HIGH"]);

function isRequestStatus(value: unknown): value is MaintenanceRequestStatus {
  return typeof value === "string" && REQUEST_STATUS_SET.has(value);
}

function isRequestPriority(value: unknown): value is MaintenanceRequestPriority {
  return typeof value === "string" && REQUEST_PRIORITY_SET.has(value);
}

function isValidAttachmentSummary(item: unknown): item is AttachmentSummary {
  return (
    isRecord(item) &&
    typeof item.id === "string" &&
    typeof item.originalName === "string" &&
    typeof item.mimeType === "string" &&
    typeof item.sizeBytes === "number" &&
    Number.isFinite(item.sizeBytes) &&
    item.sizeBytes >= 0 &&
    typeof item.createdAt === "string" &&
    typeof item.url === "string"
  );
}

function isValidTechnicianSummary(value: unknown): value is TechnicianSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.displayName === "string"
  );
}

function isValidHistoryActor(value: unknown): value is HistoryActorSummary {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    typeof value.displayName === "string" &&
    typeof value.role === "string"
  );
}

function isValidStatusHistoryEntry(entry: unknown): entry is StatusHistory {
  return (
    isRecord(entry) &&
    typeof entry.id === "string" &&
    typeof entry.requestId === "string" &&
    (entry.previousStatus === null || isRequestStatus(entry.previousStatus)) &&
    isRequestStatus(entry.newStatus) &&
    (entry.note === null || typeof entry.note === "string") &&
    typeof entry.createdAt === "string" &&
    (entry.actor === undefined || entry.actor === null || isValidHistoryActor(entry.actor))
  );
}

function isValidAssignmentHistoryEntry(
  entry: unknown,
): entry is AssignmentHistory {
  return (
    isRecord(entry) &&
    typeof entry.id === "string" &&
    typeof entry.requestId === "string" &&
    (entry.previousTechnicianId === null ||
      typeof entry.previousTechnicianId === "string") &&
    (entry.previousTechnician === null ||
      isValidTechnicianSummary(entry.previousTechnician)) &&
    (entry.newTechnicianId === null || typeof entry.newTechnicianId === "string") &&
    (entry.newTechnician === null ||
      isValidTechnicianSummary(entry.newTechnician)) &&
    typeof entry.createdAt === "string" &&
    (entry.actor === undefined || entry.actor === null || isValidHistoryActor(entry.actor))
  );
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
    (request.priority === null || isRequestPriority(request.priority)) &&
    typeof request.createdAt === "string" &&
    (request.requesterId === undefined || typeof request.requesterId === "string") &&
    isRecord(request.category) &&
    typeof request.category.name === "string" &&
    isRecord(request.campus) &&
    typeof request.campus.name === "string" &&
    Array.isArray(request.attachments) &&
    request.attachments.every(isValidAttachmentSummary)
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
      throw new RequestApiError(`${failureLabel} (${response.status}).`, {
        status: response.status,
      });
    }
    throw new RequestApiError("The request service returned an invalid response.", {
      status: response.status,
    });
  }

  if (!response.ok) {
    const code =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.code === "string"
        ? payload.error.code
        : undefined;
    throw new RequestApiError(
      getApiErrorMessage(payload, `${failureLabel} (${response.status}).`),
      { status: response.status, code },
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
  pageOrQuery: number | MaintenanceRequestListQuery,
  limitOrSignal?: number | AbortSignal,
  legacySignal?: AbortSignal,
): Promise<{ requests: MaintenanceRequest[]; meta: MaintenanceRequestListMeta }> {
  const query: MaintenanceRequestListQuery = typeof pageOrQuery === "number"
    ? { page: pageOrQuery, limit: typeof limitOrSignal === "number" ? limitOrSignal : 25 }
    : pageOrQuery;
  const signal = typeof pageOrQuery === "number"
    ? legacySignal ?? (limitOrSignal instanceof AbortSignal ? limitOrSignal : undefined)
    : (limitOrSignal instanceof AbortSignal ? limitOrSignal : undefined);
  const params = new URLSearchParams({ page: String(query.page), limit: String(query.limit) });
  query.status?.forEach((status) => params.append("status", status));
  if (query.priority) params.set("priority", query.priority);
  if (query.campusId) params.set("campusId", query.campusId);
  if (query.blockId) params.set("blockId", query.blockId);
  if (query.categoryId) params.set("categoryId", query.categoryId);
  if (query.search?.trim()) params.set("search", query.search.trim());
  if (query.sortBy) params.set("sortBy", query.sortBy);
  if (query.sortOrder) params.set("sortOrder", query.sortOrder);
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
      typeof request.campus.name !== "string" ||
      (request.requester !== undefined && request.requester !== null &&
        (!isRecord(request.requester) ||
          typeof request.requester.displayName !== "string" ||
          typeof request.requester.email !== "string"))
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

export interface AssignableTechnician {
  id: string;
  displayName: string;
  email: string;
}

export async function listActiveTechnicians(
  accessToken: string,
  signal?: AbortSignal,
): Promise<AssignableTechnician[]> {
  async function loadPage(page: number): Promise<{ users: unknown[]; totalPages: number }> {
    const params = new URLSearchParams({
      role: "TECHNICIAN",
      accountStatus: "ACTIVE",
      page: String(page),
      limit: "100",
    });
    const response = await fetch(`${getApiBaseUrl()}/api/v1/users?${params}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
      signal,
    });
    const payload = await parseApiJson(response, "The technician list failed");
    if (
      !isRecord(payload) ||
      !isRecord(payload.data) ||
      !Array.isArray(payload.data.users) ||
      !isRecord(payload.meta) ||
      typeof payload.meta.totalPages !== "number" ||
      !Number.isInteger(payload.meta.totalPages) ||
      payload.meta.totalPages < 1
    ) {
      throw new RequestApiError("The technician service returned an invalid response.");
    }
    return { users: payload.data.users, totalPages: payload.meta.totalPages };
  }

  const firstPage = await loadPage(1);
  const remainingPages = await Promise.all(
    Array.from({ length: Math.max(0, firstPage.totalPages - 1) }, (_, index) =>
      loadPage(index + 2),
    ),
  );
  const users = [...firstPage.users, ...remainingPages.flatMap(({ users: pageUsers }) => pageUsers)];
  const technicians: AssignableTechnician[] = [];
  for (const user of users) {
    if (
      !isRecord(user) ||
      typeof user.id !== "string" ||
      typeof user.displayName !== "string" ||
      typeof user.email !== "string" ||
      user.role !== "TECHNICIAN" ||
      user.accountStatus !== "ACTIVE"
    ) {
      throw new RequestApiError("The technician service returned an invalid response.");
    }
    technicians.push({ id: user.id, displayName: user.displayName, email: user.email });
  }
  return [...new Map(technicians.map((technician) => [technician.id, technician])).values()];
}

export function assignMaintenanceRequest(
  accessToken: string,
  requestId: string,
  technicianId: string,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/assign`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ technicianId }),
    },
    "The technician assignment failed",
  );
}

export function startTechnicianWork(
  accessToken: string,
  requestId: string,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/start`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
    "Starting work failed",
  );
}

export const MAX_RESOLUTION_NOTES_LENGTH = 2000;

export function resolveTechnicianWork(
  accessToken: string,
  requestId: string,
  resolutionNotes: string,
): Promise<MaintenanceRequest> {
  const trimmedNotes = resolutionNotes.trim();
  if (trimmedNotes.length < 1 || trimmedNotes.length > MAX_RESOLUTION_NOTES_LENGTH) {
    throw new RequestApiError(
      `Resolution notes must contain 1 to ${MAX_RESOLUTION_NOTES_LENGTH} characters.`,
      { code: "VALIDATION_ERROR" },
    );
  }

  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/resolve`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ resolutionNotes: trimmedNotes }),
    },
    "Resolving the request failed",
  );
}

export function getMaintenanceRequest(
  accessToken: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    },
    "The request detail failed",
  );
}

export type AdminRequestWorkflowAction = "review" | "approve" | "reject";

export function performAdminRequestWorkflowAction(
  accessToken: string,
  requestId: string,
  action: AdminRequestWorkflowAction,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/${action}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    },
    `The request could not be ${action === "review" ? "moved into review" : action === "approve" ? "approved" : "rejected"}`,
  );
}

export interface CreateMaintenanceRequestInput {
  title: string;
  description: string;
  categoryId: string;
  campusId: string;
  blockId: string;
  floorId: string | null;
  roomId: string | null;
  additionalLocationDetails: string | null;
}

export async function createMaintenanceRequest(
  accessToken: string,
  input: CreateMaintenanceRequestInput,
  idempotencyKey: string,
): Promise<MaintenanceRequest> {
  return requestSingleMaintenanceRequest(
    getApiBaseUrl() + "/api/v1/requests",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(input),
    },
    "The maintenance request could not be submitted",
  );
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("An image could not be read."));
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
      } else {
        reject(new Error("An image could not be read."));
      }
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadMaintenanceRequestAttachments(
  accessToken: string,
  requestId: string,
  files: readonly File[],
): Promise<AttachmentSummary[]> {
  const encodedFiles = await Promise.all(
    files.map(async (file) => {
      const dataUrl = await readFileAsDataUrl(file);
      const contentBase64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
      return { fileName: file.name, mimeType: file.type, contentBase64 };
    }),
  );

  const response = await fetch(
    getApiBaseUrl() + "/api/v1/requests/" + encodeURIComponent(requestId) + "/attachments",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ files: encodedFiles }),
    },
  );
  const payload = await parseApiJson(response, "The request images could not be uploaded");

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data.attachments) ||
    !payload.data.attachments.every(isValidAttachmentSummary)
  ) {
    throw new Error("The attachment service returned an invalid response.");
  }

  return payload.data.attachments;
}

function resolveAttachmentFetchUrl(
  requestId: string,
  attachment: AttachmentSummary,
): string {
  const expectedPath = `/api/v1/requests/${encodeURIComponent(requestId)}/attachments/${encodeURIComponent(attachment.id)}`;
  const rawUrl = attachment.url.trim();
  const relativePath = rawUrl.startsWith("/") ? rawUrl : expectedPath;
  if (!relativePath.startsWith("/api/v1/requests/")) {
    throw new Error("The attachment URL is invalid.");
  }
  return `${getApiBaseUrl()}${relativePath}`;
}

export function isSupportedAttachmentMimeType(mimeType: string): boolean {
  return SUPPORTED_IMAGE_MIME_TYPES.has(mimeType.trim().toLowerCase());
}

export async function fetchRequestAttachmentBlob(
  accessToken: string,
  requestId: string,
  attachment: AttachmentSummary,
  signal?: AbortSignal,
): Promise<Blob> {
  if (!isSupportedAttachmentMimeType(attachment.mimeType)) {
    throw new Error("Unsupported image format.");
  }

  const response = await fetch(
    resolveAttachmentFetchUrl(requestId, attachment),
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    },
  );

  if (!response.ok) {
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new RequestApiError(
        `The attachment failed to load (${response.status}).`,
        { status: response.status },
      );
    }
    const code =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.code === "string"
        ? payload.error.code
        : undefined;
    throw new RequestApiError(
      getApiErrorMessage(
        payload,
        `The attachment failed to load (${response.status}).`,
      ),
      { status: response.status, code },
    );
  }

  const blob = await response.blob();
  const effectiveMime = (blob.type || attachment.mimeType).trim().toLowerCase();
  if (!isSupportedAttachmentMimeType(effectiveMime)) {
    throw new Error("Unsupported image format.");
  }

  return blob;
}

export async function getRequestStatusHistory(
  accessToken: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<StatusHistory[]> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/status-history`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    },
  );
  const payload = await parseApiJson(
    response,
    "The request status history failed",
  );

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data.statusHistory) ||
    !payload.data.statusHistory.every(isValidStatusHistoryEntry)
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  return payload.data.statusHistory;
}

export async function getRequestAssignmentHistory(
  accessToken: string,
  requestId: string,
  signal?: AbortSignal,
): Promise<AssignmentHistory[]> {
  const response = await fetch(
    `${getApiBaseUrl()}/api/v1/requests/${encodeURIComponent(requestId)}/assignment-history`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      signal,
    },
  );
  const payload = await parseApiJson(
    response,
    "The request assignment history failed",
  );

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data.assignmentHistory) ||
    !payload.data.assignmentHistory.every(isValidAssignmentHistoryEntry)
  ) {
    throw new Error("The request service returned an invalid response.");
  }

  return payload.data.assignmentHistory;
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
