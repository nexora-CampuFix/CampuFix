export type RequestStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED"
  | "REJECTED"
  | "CANCELLED";

export type RequestPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export const CANCELLABLE_STATUSES: ReadonlyArray<RequestStatus> = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED"
];

export const PRIORITY_EDITABLE_STATUSES: ReadonlyArray<RequestStatus> = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS"
];

export interface ReporterIdentitySummary {
  id: string;
  email: string;
  displayName: string;
  role: "STUDENT" | "STAFF" | "ADMIN" | "TECHNICIAN";
}

export interface TechnicianSummary {
  id: string;
  displayName: string;
}

export interface StatusHistoryEntry {
  id: string;
  requestId: string;
  previousStatus: RequestStatus | null;
  newStatus: RequestStatus;
  note: string | null;
  createdAt: string;
  actorUserId?: string | null;
  actor?: ReporterIdentitySummary | null;
}

export interface AssignmentHistoryEntry {
  id: string;
  requestId: string;
  previousTechnicianId: string | null;
  previousTechnician: TechnicianSummary | null;
  newTechnicianId: string | null;
  newTechnician: TechnicianSummary | null;
  createdAt: string;
  actorUserId?: string | null;
  actor?: ReporterIdentitySummary | null;
}

export interface AttachmentItem {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  url: string;
}

export interface MaintenanceRequestItem {
  id: string;
  requestNumber: string;
  title: string;
  description: string;
  categoryId: string;
  category: {
    id: string;
    name: string;
    description: string | null;
  };
  campusId: string;
  campus: {
    id: string;
    name: string;
    code: string;
  };
  blockId: string | null;
  block: { id: string; name: string } | null;
  floorId: string | null;
  floor: { id: string; name: string } | null;
  roomId: string | null;
  room: { id: string; name: string } | null;
  additionalLocationDetails: string | null;
  assignedTechnicianId: string | null;
  assignedTechnician: TechnicianSummary | null;
  status: RequestStatus;
  priority: RequestPriority | null;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  requesterId?: string;
  requester?: ReporterIdentitySummary;
  statusHistories: StatusHistoryEntry[];
  assignmentHistories?: AssignmentHistoryEntry[];
  attachments?: AttachmentItem[];
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface PaginatedMaintenanceRequests {
  requests: MaintenanceRequestItem[];
  meta: PaginationMeta;
}

export interface CreateMaintenanceRequestPayload {
  title: string;
  description: string;
  categoryId: string;
  campusId: string;
  blockId: string;
  floorId?: string | null;
  roomId?: string | null;
  additionalLocationDetails?: string | null;
  idempotencyKey?: string;
}

export interface ListMaintenanceRequestsParams {
  status?: RequestStatus | "";
  priority?: RequestPriority | "";
  campusId?: string;
  categoryId?: string;
  search?: string;
  page?: number;
  limit?: number;
}

