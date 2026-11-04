import { Prisma, RequestStatus, UserProfile, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import { recordAuditLog } from "../audit/audit.service.js";
import { validateLocationHierarchy } from "../reference-data/reference-data.service.js";
import {
  assertCanCreateRequest,
  assertRequestOwnership,
  assertRequestReadAccess,
  buildRequestAccessWhere,
  RequestAccessTarget
} from "./maintenance-request.auth.js";
import {
  ADMIN_REQUEST_SELECT,
  STUDENT_REQUEST_SELECT,
  TECHNICIAN_REQUEST_SELECT
} from "./maintenance-request.select.js";
import {
  AdminAssignmentHistoryDto,
  AdminStatusHistoryDto,
  PrivacySafeStatusHistoryDto,
  RoleSpecificMaintenanceRequestDto,
  StudentMaintenanceRequestDto,
  TechnicianAssignmentHistoryDto,
  toAdminAssignmentHistoryDto,
  toAdminMaintenanceRequestDto,
  toAdminStatusHistoryDto,
  toPrivacySafeStatusHistoryDto,
  toStudentMaintenanceRequestDto,
  toTechnicianAssignmentHistoryDto,
  toTechnicianMaintenanceRequestDto
} from "./maintenance-request.dto.js";
import {
  CancelMaintenanceRequestInput,
  CreateMaintenanceRequestInput,
  ListRequestsQuery
} from "./maintenance-request.schema.js";

/**
 * Request statuses eligible for owner cancellation (before technician work starts).
 */
export const CANCELLABLE_REQUEST_STATUSES: ReadonlyArray<RequestStatus> = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW,
  RequestStatus.APPROVED,
  RequestStatus.ASSIGNED
];

export interface PaginatedRequestsResult {
  requests: RoleSpecificMaintenanceRequestDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function getRequestAccessTargetOrThrow(
  requestId: string
): Promise<RequestAccessTarget & { status: RequestStatus }> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      requesterId: true,
      assignedTechnicianId: true,
      status: true
    }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  return target;
}

/**
 * Creates a new maintenance request on behalf of an authenticated STUDENT_STAFF user.
 * - Strictly derives `requesterId` from `actor.id` (never from browser input).
 * - Validates active category and location hierarchy (`Campus -> Block -> Floor -> Room`).
 * - Creates the initial `SUBMITTED` status history record atomically.
 */
export async function createMaintenanceRequest(
  actor: UserProfile,
  input: CreateMaintenanceRequestInput
): Promise<StudentMaintenanceRequestDto> {
  assertCanCreateRequest(actor);

  const category = await prisma.maintenanceCategory.findUnique({
    where: { id: input.categoryId },
    select: { id: true, isActive: true }
  });

  if (!category || !category.isActive) {
    throw new AppError(
      "Selected maintenance category does not exist or is inactive",
      400,
      "INVALID_CATEGORY"
    );
  }

  const validatedLocation = await validateLocationHierarchy({
    campusId: input.campusId,
    blockId: input.blockId ?? null,
    floorId: input.floorId ?? null,
    roomId: input.roomId ?? null,
    additionalLocationDetails: input.additionalLocationDetails ?? null
  });

  const created = await prisma.$transaction(async (tx) => {
    const reqRow = await tx.maintenanceRequest.create({
      data: {
        title: input.title,
        description: input.description,
        categoryId: category.id,
        campusId: validatedLocation.campus.id,
        blockId: validatedLocation.block?.id ?? null,
        floorId: validatedLocation.floor?.id ?? null,
        roomId: validatedLocation.room?.id ?? null,
        additionalLocationDetails: validatedLocation.additionalLocationDetails,
        requesterId: actor.id,
        assignedTechnicianId: null,
        status: RequestStatus.SUBMITTED,
        priority: null
      },
      select: { id: true }
    });

    await tx.requestStatusHistory.create({
      data: {
        requestId: reqRow.id,
        actorUserId: actor.id,
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED,
        note: "Initial request submission"
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: reqRow.id },
      select: STUDENT_REQUEST_SELECT
    });
  });

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_CREATED",
    targetType: "MaintenanceRequest",
    targetId: created.id,
    metadata: {
      status: created.status,
      campusId: created.campusId,
      blockId: created.blockId,
      floorId: created.floorId,
      roomId: created.roomId,
      categoryId: created.categoryId
    }
  });

  return toStudentMaintenanceRequestDto(created);
}

/**
 * Cancels a maintenance request owned by the authenticated STUDENT_STAFF user
 * if the request is still in an eligible pre-work status (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`).
 */
export async function cancelMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input?: CancelMaintenanceRequestInput
): Promise<StudentMaintenanceRequestDto> {
  const target = await getRequestAccessTargetOrThrow(requestId);
  assertRequestOwnership(actor, target, { allowAdmin: false });

  if (!CANCELLABLE_REQUEST_STATUSES.includes(target.status)) {
    throw new AppError(
      `Request cannot be cancelled when status is ${target.status}`,
      400,
      "INVALID_STATUS_TRANSITION"
    );
  }

  const note = input?.note ?? "Cancelled by requester";

  const updated = await prisma.$transaction(async (tx) => {
    await tx.maintenanceRequest.update({
      where: { id: requestId },
      data: {
        status: RequestStatus.CANCELLED
      }
    });

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: target.status,
        newStatus: RequestStatus.CANCELLED,
        note
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: STUDENT_REQUEST_SELECT
    });
  });

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_CANCELLED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus: target.status,
      newStatus: RequestStatus.CANCELLED
    }
  });

  return toStudentMaintenanceRequestDto(updated);
}

export async function listAccessibleRequests(
  actor: UserProfile,
  query: ListRequestsQuery
): Promise<PaginatedRequestsResult> {
  const accessWhere = buildRequestAccessWhere(actor, query.search);

  const where: Prisma.MaintenanceRequestWhereInput = {
    ...accessWhere,
    ...(query.status ? { status: query.status } : {}),
    ...(query.priority ? { priority: query.priority } : {}),
    ...(query.campusId ? { campusId: query.campusId } : {}),
    ...(query.blockId ? { blockId: query.blockId } : {}),
    ...(query.floorId ? { floorId: query.floorId } : {}),
    ...(query.roomId ? { roomId: query.roomId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(actor.role === UserRole.ADMIN && query.requesterId
      ? { requesterId: query.requesterId }
      : {}),
    ...(actor.role === UserRole.ADMIN && query.assignedTechnicianId
      ? { assignedTechnicianId: query.assignedTechnicianId }
      : {})
  };

  const skip = (query.page - 1) * query.limit;
  const orderBy: Prisma.MaintenanceRequestOrderByWithRelationInput[] = [
    { createdAt: "desc" },
    { id: "desc" }
  ];

  if (actor.role === UserRole.TECHNICIAN) {
    const [rows, total] = await Promise.all([
      prisma.maintenanceRequest.findMany({
        where,
        select: TECHNICIAN_REQUEST_SELECT,
        orderBy,
        skip,
        take: query.limit
      }),
      prisma.maintenanceRequest.count({ where })
    ]);

    return {
      requests: rows.map(toTechnicianMaintenanceRequestDto),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit))
      }
    };
  }

  if (actor.role === UserRole.STUDENT_STAFF) {
    const [rows, total] = await Promise.all([
      prisma.maintenanceRequest.findMany({
        where,
        select: STUDENT_REQUEST_SELECT,
        orderBy,
        skip,
        take: query.limit
      }),
      prisma.maintenanceRequest.count({ where })
    ]);

    return {
      requests: rows.map(toStudentMaintenanceRequestDto),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit))
      }
    };
  }

  // ADMIN
  const [rows, total] = await Promise.all([
    prisma.maintenanceRequest.findMany({
      where,
      select: ADMIN_REQUEST_SELECT,
      orderBy,
      skip,
      take: query.limit
    }),
    prisma.maintenanceRequest.count({ where })
  ]);

  return {
    requests: rows.map(toAdminMaintenanceRequestDto),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getAccessibleRequestById(
  actor: UserProfile,
  requestId: string
): Promise<RoleSpecificMaintenanceRequestDto> {
  const target = await getRequestAccessTargetOrThrow(requestId);
  assertRequestReadAccess(actor, target);

  if (actor.role === UserRole.TECHNICIAN) {
    const row = await prisma.maintenanceRequest.findUnique({
      where: { id: requestId },
      select: TECHNICIAN_REQUEST_SELECT
    });
    if (!row) {
      throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
    }
    return toTechnicianMaintenanceRequestDto(row);
  }

  if (actor.role === UserRole.STUDENT_STAFF) {
    const row = await prisma.maintenanceRequest.findUnique({
      where: { id: requestId },
      select: STUDENT_REQUEST_SELECT
    });
    if (!row) {
      throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
    }
    return toStudentMaintenanceRequestDto(row);
  }

  const row = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: ADMIN_REQUEST_SELECT
  });
  if (!row) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }
  return toAdminMaintenanceRequestDto(row);
}

export async function getAccessibleRequestStatusHistory(
  actor: UserProfile,
  requestId: string
): Promise<Array<PrivacySafeStatusHistoryDto | AdminStatusHistoryDto>> {
  const target = await getRequestAccessTargetOrThrow(requestId);
  assertRequestReadAccess(actor, target);

  if (actor.role === UserRole.ADMIN) {
    const rows = await prisma.requestStatusHistory.findMany({
      where: { requestId },
      select: {
        id: true,
        requestId: true,
        actorUserId: true,
        actor: {
          select: {
            id: true,
            email: true,
            displayName: true,
            role: true
          }
        },
        previousStatus: true,
        newStatus: true,
        note: true,
        createdAt: true
      },
      orderBy: { createdAt: "asc" }
    });
    return rows.map(toAdminStatusHistoryDto);
  }

  // For TECHNICIAN and STUDENT_STAFF: never select or return actorUserId/actor
  const rows = await prisma.requestStatusHistory.findMany({
    where: { requestId },
    select: {
      id: true,
      requestId: true,
      previousStatus: true,
      newStatus: true,
      note: true,
      createdAt: true
    },
    orderBy: { createdAt: "asc" }
  });

  return rows.map(toPrivacySafeStatusHistoryDto);
}

export async function getAccessibleRequestAssignmentHistory(
  actor: UserProfile,
  requestId: string
): Promise<Array<TechnicianAssignmentHistoryDto | AdminAssignmentHistoryDto>> {
  const target = await getRequestAccessTargetOrThrow(requestId);
  assertRequestReadAccess(actor, target);

  if (actor.role === UserRole.ADMIN) {
    const rows = await prisma.assignmentHistory.findMany({
      where: { requestId },
      select: {
        id: true,
        requestId: true,
        actorUserId: true,
        actor: {
          select: {
            id: true,
            email: true,
            displayName: true,
            role: true
          }
        },
        previousTechnicianId: true,
        previousTechnician: {
          select: {
            id: true,
            displayName: true
          }
        },
        newTechnicianId: true,
        newTechnician: {
          select: {
            id: true,
            displayName: true
          }
        },
        createdAt: true
      },
      orderBy: { createdAt: "asc" }
    });
    return rows.map(toAdminAssignmentHistoryDto);
  }

  const rows = await prisma.assignmentHistory.findMany({
    where: { requestId },
    select: {
      id: true,
      requestId: true,
      previousTechnicianId: true,
      previousTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      newTechnicianId: true,
      newTechnician: {
        select: {
          id: true,
          displayName: true
        }
      },
      createdAt: true
    },
    orderBy: { createdAt: "asc" }
  });

  return rows.map(toTechnicianAssignmentHistoryDto);
}

