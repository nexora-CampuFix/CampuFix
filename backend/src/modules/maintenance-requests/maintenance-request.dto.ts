import { RequestPriority, RequestStatus, UserRole } from "@prisma/client";
import {
  ReporterIdentityDto,
  TechnicianSummaryDto,
  toReporterIdentityDto,
  toTechnicianSummaryDto
} from "../users/user.dto.js";
import {
  AdminRequestRow,
  StudentRequestRow,
  TechnicianRequestRow
} from "./maintenance-request.select.js";

export interface CategorySummaryDto {
  id: string;
  name: string;
  description: string | null;
}

export interface CampusSummaryDto {
  id: string;
  name: string;
  code: string;
}

export interface LocationItemSummaryDto {
  id: string;
  name: string;
}

/**
 * Status history DTO safe for TECHNICIAN and STUDENT_STAFF.
 * Does NOT contain `actorUserId` or `actor`, preventing requester ID leakage
 * on the initial `SUBMITTED` or `CANCELLED` transitions.
 */
export interface PrivacySafeStatusHistoryDto {
  id: string;
  requestId: string;
  previousStatus: RequestStatus | null;
  newStatus: RequestStatus;
  note: string | null;
  createdAt: string;
}

/**
 * Status history DTO for ADMIN (includes actor identity).
 */
export interface AdminStatusHistoryDto extends PrivacySafeStatusHistoryDto {
  actorUserId: string | null;
  actor: ReporterIdentityDto | null;
}

/**
 * Assignment history DTO safe for TECHNICIAN (omits admin actor identity).
 */
export interface TechnicianAssignmentHistoryDto {
  id: string;
  requestId: string;
  previousTechnicianId: string | null;
  previousTechnician: TechnicianSummaryDto | null;
  newTechnicianId: string | null;
  newTechnician: TechnicianSummaryDto | null;
  createdAt: string;
}

/**
 * Assignment history DTO for ADMIN (includes actor identity).
 */
export interface AdminAssignmentHistoryDto extends TechnicianAssignmentHistoryDto {
  actorUserId: string | null;
  actor: ReporterIdentityDto | null;
}

/**
 * Base maintenance request fields shared across all roles (excluding reporter identity).
 */
import { AttachmentDto, toAttachmentDto } from "./maintenance-request.attachments.js";

export interface BaseMaintenanceRequestDto {
  id: string;
  requestNumber: string;
  title: string;
  description: string;
  categoryId: string;
  category: CategorySummaryDto;
  campusId: string;
  campus: CampusSummaryDto;
  blockId: string | null;
  block: LocationItemSummaryDto | null;
  floorId: string | null;
  floor: LocationItemSummaryDto | null;
  roomId: string | null;
  room: LocationItemSummaryDto | null;
  additionalLocationDetails: string | null;
  assignedTechnicianId: string | null;
  assignedTechnician: TechnicianSummaryDto | null;
  status: RequestStatus;
  priority: RequestPriority | null;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  attachments: AttachmentDto[];
}

/**
 * TECHNICIAN response DTO.
 * Strictly omits `requesterId`, `requester`, `reporter`, `reporterId`, `reporterName`, `reporterEmail`
 * and any equivalent reporter identity fields.
 */
export interface TechnicianMaintenanceRequestDto extends BaseMaintenanceRequestDto {
  statusHistories: PrivacySafeStatusHistoryDto[];
  assignmentHistories: TechnicianAssignmentHistoryDto[];
}

/**
 * STUDENT_STAFF response DTO (for the requester's own maintenance requests).
 */
export interface StudentMaintenanceRequestDto extends BaseMaintenanceRequestDto {
  requesterId: string;
  statusHistories: PrivacySafeStatusHistoryDto[];
}

/**
 * ADMIN response DTO (includes full reporter identity and full history).
 */
export interface AdminMaintenanceRequestDto extends BaseMaintenanceRequestDto {
  requesterId: string;
  requester: ReporterIdentityDto;
  statusHistories: AdminStatusHistoryDto[];
  assignmentHistories: AdminAssignmentHistoryDto[];
}

export type RoleSpecificMaintenanceRequestDto =
  | TechnicianMaintenanceRequestDto
  | StudentMaintenanceRequestDto
  | AdminMaintenanceRequestDto;

export function toPrivacySafeStatusHistoryDto(row: {
  id: string;
  requestId: string;
  previousStatus: RequestStatus | null;
  newStatus: RequestStatus;
  note: string | null;
  createdAt: Date;
}): PrivacySafeStatusHistoryDto {
  return {
    id: row.id,
    requestId: row.requestId,
    previousStatus: row.previousStatus,
    newStatus: row.newStatus,
    note: row.note,
    createdAt: row.createdAt.toISOString()
  };
}

export function toAdminStatusHistoryDto(row: {
  id: string;
  requestId: string;
  actorUserId: string | null;
  actor: {
    id: string;
    email: string;
    displayName: string;
    role: UserRole;
  } | null;
  previousStatus: RequestStatus | null;
  newStatus: RequestStatus;
  note: string | null;
  createdAt: Date;
}): AdminStatusHistoryDto {
  return {
    ...toPrivacySafeStatusHistoryDto(row),
    actorUserId: row.actorUserId,
    actor: row.actor ? toReporterIdentityDto(row.actor) : null
  };
}

export function toTechnicianAssignmentHistoryDto(row: {
  id: string;
  requestId: string;
  previousTechnicianId: string | null;
  previousTechnician: { id: string; displayName: string } | null;
  newTechnicianId: string | null;
  newTechnician: { id: string; displayName: string } | null;
  createdAt: Date;
}): TechnicianAssignmentHistoryDto {
  return {
    id: row.id,
    requestId: row.requestId,
    previousTechnicianId: row.previousTechnicianId,
    previousTechnician: row.previousTechnician
      ? toTechnicianSummaryDto(row.previousTechnician)
      : null,
    newTechnicianId: row.newTechnicianId,
    newTechnician: row.newTechnician ? toTechnicianSummaryDto(row.newTechnician) : null,
    createdAt: row.createdAt.toISOString()
  };
}

export function toAdminAssignmentHistoryDto(row: {
  id: string;
  requestId: string;
  actorUserId: string | null;
  actor: {
    id: string;
    email: string;
    displayName: string;
    role: UserRole;
  } | null;
  previousTechnicianId: string | null;
  previousTechnician: { id: string; displayName: string } | null;
  newTechnicianId: string | null;
  newTechnician: { id: string; displayName: string } | null;
  createdAt: Date;
}): AdminAssignmentHistoryDto {
  return {
    ...toTechnicianAssignmentHistoryDto(row),
    actorUserId: row.actorUserId,
    actor: row.actor ? toReporterIdentityDto(row.actor) : null
  };
}

function toBaseRequestDto(
  row: TechnicianRequestRow | StudentRequestRow | AdminRequestRow
): BaseMaintenanceRequestDto {
  return {
    id: row.id,
    requestNumber: row.requestNumber,
    title: row.title,
    description: row.description,
    categoryId: row.categoryId,
    category: {
      id: row.category.id,
      name: row.category.name,
      description: row.category.description
    },
    campusId: row.campusId,
    campus: {
      id: row.campus.id,
      name: row.campus.name,
      code: row.campus.code
    },
    blockId: row.blockId,
    block: row.block ? { id: row.block.id, name: row.block.name } : null,
    floorId: row.floorId,
    floor: row.floor ? { id: row.floor.id, name: row.floor.name } : null,
    roomId: row.roomId,
    room: row.room ? { id: row.room.id, name: row.room.name } : null,
    additionalLocationDetails: row.additionalLocationDetails,
    assignedTechnicianId: row.assignedTechnicianId,
    assignedTechnician: row.assignedTechnician
      ? toTechnicianSummaryDto(row.assignedTechnician)
      : null,
    status: row.status,
    priority: row.priority,
    resolutionNotes: row.resolutionNotes,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    closedAt: row.closedAt ? row.closedAt.toISOString() : null,
    attachments: row.attachments.map((att) => toAttachmentDto(row.id, att))
  };
}

export function toTechnicianMaintenanceRequestDto(
  row: TechnicianRequestRow
): TechnicianMaintenanceRequestDto {
  return {
    ...toBaseRequestDto(row),
    statusHistories: row.statusHistories.map(toPrivacySafeStatusHistoryDto),
    assignmentHistories: row.assignmentHistories.map(toTechnicianAssignmentHistoryDto)
  };
}

export function toStudentMaintenanceRequestDto(
  row: StudentRequestRow
): StudentMaintenanceRequestDto {
  return {
    ...toBaseRequestDto(row),
    requesterId: row.requesterId,
    statusHistories: row.statusHistories.map(toPrivacySafeStatusHistoryDto)
  };
}

export function toAdminMaintenanceRequestDto(
  row: AdminRequestRow
): AdminMaintenanceRequestDto {
  return {
    ...toBaseRequestDto(row),
    requesterId: row.requesterId,
    requester: toReporterIdentityDto(row.requester),
    statusHistories: row.statusHistories.map(toAdminStatusHistoryDto),
    assignmentHistories: row.assignmentHistories.map(toAdminAssignmentHistoryDto)
  };
}

