import { Prisma, UserProfile, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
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
  TechnicianAssignmentHistoryDto,
  toAdminAssignmentHistoryDto,
  toAdminMaintenanceRequestDto,
  toAdminStatusHistoryDto,
  toPrivacySafeStatusHistoryDto,
  toStudentMaintenanceRequestDto,
  toTechnicianAssignmentHistoryDto,
  toTechnicianMaintenanceRequestDto
} from "./maintenance-request.dto.js";
import { ListRequestsQuery } from "./maintenance-request.schema.js";

export interface PaginatedRequestsResult {
  requests: RoleSpecificMaintenanceRequestDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function getRequestAccessTargetOrThrow(requestId: string): Promise<RequestAccessTarget> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      requesterId: true,
      assignedTechnicianId: true
    }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  return target;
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
    ...(query.categoryId ? { categoryId: query.categoryId } : {})
  };

  const skip = (query.page - 1) * query.limit;
  const orderBy: Prisma.MaintenanceRequestOrderByWithRelationInput = {
    createdAt: "desc"
  };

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

