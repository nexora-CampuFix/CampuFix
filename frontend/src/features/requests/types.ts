import type { UserRole } from "../profile/types";

export type MaintenanceRequestStatus =
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "APPROVED"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED"
  | "REJECTED"
  | "CANCELLED";

export type MaintenanceRequestPriority =
  | "LOW"
  | "MEDIUM"
  | "HIGH";

export interface LocationSummary {
  id: string;
  name: string;
}

export interface CategorySummary {
  id: string;
  name: string;
  description: string | null;
}

export interface CampusSummary {
  id: string;
  name: string;
  code: string;
}

export interface AttachmentSummary {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  url: string;
}

export interface HistoryActorSummary {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

export interface TechnicianSummary {
  id: string;
  displayName: string;
}

export interface StatusHistory {
  id: string;
  requestId: string;
  previousStatus: MaintenanceRequestStatus | null;
  newStatus: MaintenanceRequestStatus;
  note: string | null;
  createdAt: string;
  actorUserId?: string | null;
  actor?: HistoryActorSummary | null;
}

export interface AssignmentHistory {
  id: string;
  requestId: string;
  previousTechnicianId: string | null;
  previousTechnician: TechnicianSummary | null;
  newTechnicianId: string | null;
  newTechnician: TechnicianSummary | null;
  createdAt: string;
  actorUserId?: string | null;
  actor?: HistoryActorSummary | null;
}

export interface MaintenanceRequest {
  id: string;
  requestNumber: string;
  title: string;
  description: string;
  categoryId: string;
  category: CategorySummary;
  campusId: string;
  campus: CampusSummary;
  blockId: string | null;
  block: LocationSummary | null;
  floorId: string | null;
  floor: LocationSummary | null;
  roomId: string | null;
  room: LocationSummary | null;
  additionalLocationDetails: string | null;
  assignedTechnicianId: string | null;
  assignedTechnician: { id: string; displayName: string } | null;
  status: MaintenanceRequestStatus;
  priority: MaintenanceRequestPriority | null;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  requesterId?: string;
  requester?: {
    id: string;
    email: string;
    displayName: string;
    role: UserRole;
  } | null;
  attachments: AttachmentSummary[];
  statusHistories: StatusHistory[];
}

export interface MaintenanceRequestListQuery {
  page: number;
  limit: number;
  status?: readonly MaintenanceRequestStatus[];
  priority?: MaintenanceRequestPriority;
  campusId?: string;
  blockId?: string;
  categoryId?: string;
  search?: string;
  sortBy?: "createdAt" | "priority";
  sortOrder?: "asc" | "desc";
}

export interface MaintenanceRequestListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

