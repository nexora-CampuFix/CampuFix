import {
  AccountStatus,
  Prisma,
  RequestPriority,
  RequestStatus,
  UserProfile,
  UserRole
} from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import { recordAuditLog } from "../audit/audit.service.js";
import { validateLocationHierarchy } from "../reference-data/reference-data.service.js";
import { isRequesterRole } from "../../middleware/authorize.js";
import {
  assertAdminWorkflowAccess,
  assertCanCancelRequest,
  assertCanCreateRequest,
  assertRequestOwnership,
  assertRequestReadAccess,
  assertTechnicianAssignment,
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
  AdminMaintenanceRequestDto,
  AdminStatusHistoryDto,
  PrivacySafeStatusHistoryDto,
  RoleSpecificMaintenanceRequestDto,
  StudentMaintenanceRequestDto,
  TechnicianAssignmentHistoryDto,
  TechnicianMaintenanceRequestDto,
  toAdminAssignmentHistoryDto,
  toAdminMaintenanceRequestDto,
  toAdminStatusHistoryDto,
  toPrivacySafeStatusHistoryDto,
  toStudentMaintenanceRequestDto,
  toTechnicianAssignmentHistoryDto,
  toTechnicianMaintenanceRequestDto
} from "./maintenance-request.dto.js";
import {
  ApproveMaintenanceRequestInput,
  AssignTechnicianInput,
  CancelMaintenanceRequestInput,
  CloseMaintenanceRequestInput,
  CreateMaintenanceRequestInput,
  ListRequestsQuery,
  ReassignTechnicianInput,
  RejectMaintenanceRequestInput,
  ResolveMaintenanceRequestInput,
  ReviewMaintenanceRequestInput,
  StartMaintenanceWorkInput,
  UpdateRequestPriorityInput
} from "./maintenance-request.schema.js";

/**
 * Request statuses eligible for owner cancellation (only before admin approval
 * and technician assignment have ever occurred).
 */
export const CANCELLABLE_REQUEST_STATUSES: ReadonlyArray<RequestStatus> = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW
];

/**
 * Request statuses eligible for administrative rejection.
 */
export const REJECTABLE_REQUEST_STATUSES: ReadonlyArray<RequestStatus> = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW
];

/**
 * Request statuses eligible for priority assignment/updates by an administrator.
 */
export const PRIORITY_EDITABLE_STATUSES: ReadonlyArray<RequestStatus> = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW,
  RequestStatus.APPROVED,
  RequestStatus.ASSIGNED,
  RequestStatus.IN_PROGRESS
];

/**
 * Request statuses eligible for technician reassignment by an administrator.
 */
export const REASSIGNABLE_REQUEST_STATUSES: ReadonlyArray<RequestStatus> = [
  RequestStatus.ASSIGNED,
  RequestStatus.IN_PROGRESS
];

const TX_OPTIONS = {
  maxWait: 15000,
  timeout: 30000
} as const;

export interface PaginatedRequestsResult {
  requests: RoleSpecificMaintenanceRequestDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

async function lockRequestRow(
  tx: Prisma.TransactionClient,
  requestId: string
): Promise<void> {
  if (typeof tx.$queryRaw === "function") {
    await tx.$queryRaw`SELECT id FROM "maintenance_requests" WHERE id = ${requestId} FOR UPDATE`;
  }
}

async function getRequestAccessTargetInTxOrThrow(
  tx: Prisma.TransactionClient,
  requestId: string
): Promise<
  RequestAccessTarget & {
    id: string;
    status: RequestStatus;
    priority: RequestPriority | null;
  }
> {
  const target = await tx.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      requesterId: true,
      assignedTechnicianId: true,
      status: true,
      priority: true
    }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  return target;
}

async function getRequestAccessTargetOrThrow(
  requestId: string
): Promise<
  RequestAccessTarget & {
    status: RequestStatus;
    priority: RequestPriority | null;
  }
> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: {
      id: true,
      requesterId: true,
      assignedTechnicianId: true,
      status: true,
      priority: true
    }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  return target;
}

async function getActiveTechnicianOrThrow(technicianId: string): Promise<{
  id: string;
  displayName: string;
}> {
  const profile = await prisma.userProfile.findUnique({
    where: { id: technicianId },
    select: {
      id: true,
      displayName: true,
      role: true,
      accountStatus: true
    }
  });

  if (
    !profile ||
    profile.role !== UserRole.TECHNICIAN ||
    profile.accountStatus !== AccountStatus.ACTIVE
  ) {
    throw new AppError(
      "Selected user does not exist or is not an active technician",
      400,
      "INVALID_TECHNICIAN"
    );
  }

  return {
    id: profile.id,
    displayName: profile.displayName
  };
}

export async function assertAssignedTechnicianForRequest(
  actor: UserProfile,
  requestId: string
): Promise<void> {
  if (actor.role !== UserRole.TECHNICIAN) {
    throw new AppError(
      "Only an assigned technician can perform this action",
      403,
      "FORBIDDEN"
    );
  }
  const target = await getRequestAccessTargetOrThrow(requestId);
  assertTechnicianAssignment(actor, target);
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

  const normalizedIdempotencyKey = input.idempotencyKey?.trim() || null;
  if (normalizedIdempotencyKey) {
    const existing = await prisma.maintenanceRequest.findUnique({
      where: {
        requesterId_idempotencyKey: {
          requesterId: actor.id,
          idempotencyKey: normalizedIdempotencyKey
        }
      },
      select: STUDENT_REQUEST_SELECT
    });
    if (existing) {
      return toStudentMaintenanceRequestDto(existing);
    }
  }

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
    blockId: input.blockId,
    floorId: input.floorId ?? null,
    roomId: input.roomId ?? null,
    additionalLocationDetails: input.additionalLocationDetails ?? null
  });

  let createdId: string;
  try {
    createdId = await prisma.$transaction(async (tx) => {
      const seqRows = await tx.$queryRaw<Array<{ seq: bigint }>>`
        SELECT nextval('maintenance_request_number_seq') AS seq
      `;
      const seqValue = seqRows[0]?.seq ?? BigInt(Date.now());
      const requestNumber = `CF-${new Date().getUTCFullYear()}-${String(seqValue).padStart(6, "0")}`;

      const reqRow = await tx.maintenanceRequest.create({
        data: {
          requestNumber,
          idempotencyKey: normalizedIdempotencyKey,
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
          priority: RequestPriority.MEDIUM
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

      return reqRow.id;
    }, TX_OPTIONS);
  } catch (err) {
    if (
      normalizedIdempotencyKey &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const existing = await prisma.maintenanceRequest.findUnique({
        where: {
          requesterId_idempotencyKey: {
            requesterId: actor.id,
            idempotencyKey: normalizedIdempotencyKey
          }
        },
        select: STUDENT_REQUEST_SELECT
      });
      if (existing) {
        return toStudentMaintenanceRequestDto(existing);
      }
    }
    throw err;
  }

  const created = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: createdId },
    select: STUDENT_REQUEST_SELECT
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
 * Enforces requester cancellation eligibility atomically inside the locked transaction:
 * - Rejects already-cancelled requests with 409 REQUEST_ALREADY_CANCELLED (safe conflict response,
 *   preventing duplicate cancellation events or state corruption).
 * - Rejects APPROVED/ASSIGNED requests and any request with persisted approval or technician
 *   assignment history (even if status later changed or assignment was removed) with
 *   409 CANCELLATION_LOCKED.
 * - Rejects non-cancellable / terminal statuses (IN_PROGRESS, RESOLVED, REJECTED)
 *   with 400 INVALID_STATUS_TRANSITION.
 */
async function assertRequesterCancellationAllowed(
  tx: Prisma.TransactionClient,
  target: {
    id: string;
    status: RequestStatus;
    assignedTechnicianId: string | null;
  }
): Promise<void> {
  if (target.status === RequestStatus.CANCELLED) {
    throw new AppError(
      "This maintenance request has already been cancelled",
      409,
      "REQUEST_ALREADY_CANCELLED"
    );
  }

  if (target.status === RequestStatus.APPROVED) {
    throw new AppError(
      "Request cancellation is permanently locked after administrator approval",
      409,
      "CANCELLATION_LOCKED"
    );
  }

  if (target.status === RequestStatus.ASSIGNED) {
    throw new AppError(
      "Request cancellation is permanently locked after a technician has been assigned",
      409,
      "CANCELLATION_LOCKED"
    );
  }

  if (!CANCELLABLE_REQUEST_STATUSES.includes(target.status)) {
    throw new AppError(
      `Request cannot be cancelled when status is ${target.status}`,
      400,
      "INVALID_STATUS_TRANSITION"
    );
  }

  if (target.assignedTechnicianId !== null) {
    throw new AppError(
      "Request cancellation is permanently locked after a technician has been assigned",
      409,
      "CANCELLATION_LOCKED"
    );
  }

  const [priorApprovals, priorAssignmentEvents, priorAssignedStatuses] =
    await Promise.all([
      tx.requestStatusHistory.count({
        where: {
          requestId: target.id,
          OR: [
            { newStatus: RequestStatus.APPROVED },
            { previousStatus: RequestStatus.APPROVED }
          ]
        }
      }),
      tx.assignmentHistory.count({
        where: {
          requestId: target.id
        }
      }),
      tx.requestStatusHistory.count({
        where: {
          requestId: target.id,
          OR: [
            { newStatus: RequestStatus.ASSIGNED },
            { previousStatus: RequestStatus.ASSIGNED },
            { newStatus: RequestStatus.IN_PROGRESS },
            { previousStatus: RequestStatus.IN_PROGRESS }
          ]
        }
      })
    ]);

  if (priorApprovals > 0) {
    throw new AppError(
      "Request cancellation is permanently locked after administrator approval",
      409,
      "CANCELLATION_LOCKED"
    );
  }

  if (priorAssignmentEvents > 0 || priorAssignedStatuses > 0) {
    throw new AppError(
      "Request cancellation is permanently locked after a technician assignment has occurred",
      409,
      "CANCELLATION_LOCKED"
    );
  }
}

/**
 * Cancels a maintenance request owned by the authenticated STUDENT or STAFF user
 * only when status is SUBMITTED or UNDER_REVIEW and neither Administrator approval
 * nor Maintenance Technician assignment has ever occurred.
 * Uses a row-level lock (`FOR UPDATE`), durable history lock checks, and a conditional
 * update inside a transaction so repeated requests and concurrent approval/assignment
 * cannot bypass eligibility or corrupt history.
 */
export async function cancelMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input?: CancelMaintenanceRequestInput
): Promise<StudentMaintenanceRequestDto> {
  assertCanCancelRequest(actor);

  const note = input?.note ?? "Cancelled by requester";

  const { previousStatus, updated } = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);
    assertRequestOwnership(actor, target, { allowAdmin: false });
    await assertRequesterCancellationAllowed(tx, target);

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        requesterId: actor.id,
        status: target.status,
        assignedTechnicianId: null
      },
      data: {
        status: RequestStatus.CANCELLED
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status or assignment changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: target.status,
        newStatus: RequestStatus.CANCELLED,
        note
      }
    });

    const row = await tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: STUDENT_REQUEST_SELECT
    });

    return { previousStatus: target.status, updated: row };
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_CANCELLED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      requestNumber: updated.requestNumber,
      previousStatus,
      newStatus: RequestStatus.CANCELLED,
      note
    }
  });

  return toStudentMaintenanceRequestDto(updated);
}

export type ListRequestsInput = Omit<ListRequestsQuery, "sortBy" | "sortOrder"> & {
  sortBy?: ListRequestsQuery["sortBy"];
  sortOrder?: ListRequestsQuery["sortOrder"];
};

export async function listAccessibleRequests(
  actor: UserProfile,
  query: ListRequestsInput
): Promise<PaginatedRequestsResult> {
  const accessWhere = buildRequestAccessWhere(actor, query.search);

  const statusWhere: Prisma.MaintenanceRequestWhereInput =
    query.status && query.status.length > 0
      ? query.status.length === 1
        ? { status: query.status[0]! }
        : { status: { in: query.status } }
      : {};

  const where: Prisma.MaintenanceRequestWhereInput = {
    ...accessWhere,
    ...statusWhere,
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
  const sortBy = query.sortBy ?? "createdAt";
  const sortOrder = query.sortOrder ?? "desc";
  const orderBy: Prisma.MaintenanceRequestOrderByWithRelationInput[] =
    sortBy === "priority"
      ? [
          { priority: { sort: sortOrder, nulls: "last" } },
          { createdAt: "desc" },
          { id: "desc" }
        ]
      : [{ createdAt: sortOrder }, { id: sortOrder }];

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

  if (isRequesterRole(actor.role)) {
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

  if (isRequesterRole(actor.role)) {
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

/**
 * Administrative action: Moves a SUBMITTED request to UNDER_REVIEW.
 * Uses row-level locking (`FOR UPDATE`) and a conditional update to prevent
 * concurrent cancellation or transition races.
 */
export async function reviewMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input?: ReviewMaintenanceRequestInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);

  const note = input?.note ?? "Moved to Under Review";

  const updated = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

    if (target.status !== RequestStatus.SUBMITTED) {
      throw new AppError(
        `Request cannot be moved to Under Review when status is ${target.status}`,
        400,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        status: RequestStatus.SUBMITTED
      },
      data: {
        status: RequestStatus.UNDER_REVIEW
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: RequestStatus.SUBMITTED,
        newStatus: RequestStatus.UNDER_REVIEW,
        note
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: ADMIN_REQUEST_SELECT
    });
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_REVIEWED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus: RequestStatus.SUBMITTED,
      newStatus: RequestStatus.UNDER_REVIEW
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Approves an UNDER_REVIEW request (`UNDER_REVIEW -> APPROVED`).
 * Uses row-level locking (`FOR UPDATE`) and a conditional update so concurrent
 * requester cancellation cannot race with or bypass administrative approval.
 */
export async function approveMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input?: ApproveMaintenanceRequestInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);

  const note = input?.note ?? "Request approved";

  const updated = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

    if (target.status !== RequestStatus.UNDER_REVIEW) {
      throw new AppError(
        `Request cannot be approved when status is ${target.status}`,
        400,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        status: RequestStatus.UNDER_REVIEW
      },
      data: {
        status: RequestStatus.APPROVED,
        ...(input?.priority ? { priority: input.priority } : {})
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: RequestStatus.UNDER_REVIEW,
        newStatus: RequestStatus.APPROVED,
        note
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: ADMIN_REQUEST_SELECT
    });
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_APPROVED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus: RequestStatus.UNDER_REVIEW,
      newStatus: RequestStatus.APPROVED,
      priority: updated.priority
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Rejects a SUBMITTED or UNDER_REVIEW request (`-> REJECTED`).
 * Uses row-level locking (`FOR UPDATE`) and a conditional update to prevent
 * concurrent cancellation or transition races.
 */
export async function rejectMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input?: RejectMaintenanceRequestInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);

  const note = input?.note ?? input?.reason ?? "Request rejected";

  const { previousStatus, updated } = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

    if (!REJECTABLE_REQUEST_STATUSES.includes(target.status)) {
      throw new AppError(
        `Request cannot be rejected when status is ${target.status}`,
        400,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        status: target.status
      },
      data: {
        status: RequestStatus.REJECTED
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: target.status,
        newStatus: RequestStatus.REJECTED,
        note
      }
    });

    const row = await tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: ADMIN_REQUEST_SELECT
    });

    return { previousStatus: target.status, updated: row };
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_REJECTED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus,
      newStatus: RequestStatus.REJECTED
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Sets or updates the priority (`LOW | MEDIUM | HIGH`)
 * of an active maintenance request.
 */
export async function updateMaintenanceRequestPriority(
  actor: UserProfile,
  requestId: string,
  input: UpdateRequestPriorityInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);

  const { previousPriority, status, updated } = await prisma.$transaction(
    async (tx) => {
      await lockRequestRow(tx, requestId);
      const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

      if (!PRIORITY_EDITABLE_STATUSES.includes(target.status)) {
        throw new AppError(
          `Cannot set priority when request status is ${target.status}`,
          400,
          "INVALID_STATUS_TRANSITION"
        );
      }

      const updatedResult = await tx.maintenanceRequest.updateMany({
        where: {
          id: requestId,
          status: target.status
        },
        data: {
          priority: input.priority
        }
      });

      if (updatedResult.count !== 1) {
        throw new AppError(
          "Request status changed concurrently. Please refresh and try again.",
          409,
          "CONCURRENT_MODIFICATION"
        );
      }

      const row = await tx.maintenanceRequest.findUniqueOrThrow({
        where: { id: requestId },
        select: ADMIN_REQUEST_SELECT
      });

      return {
        previousPriority: target.priority,
        status: target.status,
        updated: row
      };
    },
    TX_OPTIONS
  );

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_PRIORITY_UPDATED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousPriority,
      newPriority: input.priority,
      status
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Assigns an active technician to an APPROVED request (`APPROVED -> ASSIGNED`).
 * Preserves both status history and assignment history.
 * Uses row-level locking (`FOR UPDATE`) and a conditional update so concurrent
 * operations cannot race with or bypass technician assignment.
 */
export async function assignTechnicianToRequest(
  actor: UserProfile,
  requestId: string,
  input: AssignTechnicianInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);

  const technician = await getActiveTechnicianOrThrow(input.technicianId);
  const note = input.note ?? `Assigned to technician ${technician.displayName}`;

  const { previousTechnicianId, updated } = await prisma.$transaction(
    async (tx) => {
      await lockRequestRow(tx, requestId);
      const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

      if (target.status !== RequestStatus.APPROVED) {
        throw new AppError(
          `Request can only be assigned when status is APPROVED (current status: ${target.status})`,
          400,
          "INVALID_STATUS_TRANSITION"
        );
      }

      const updatedResult = await tx.maintenanceRequest.updateMany({
        where: {
          id: requestId,
          status: RequestStatus.APPROVED
        },
        data: {
          assignedTechnicianId: technician.id,
          status: RequestStatus.ASSIGNED
        }
      });

      if (updatedResult.count !== 1) {
        throw new AppError(
          "Request status or assignment changed concurrently. Please refresh and try again.",
          409,
          "CONCURRENT_MODIFICATION"
        );
      }

      await tx.assignmentHistory.create({
        data: {
          requestId,
          actorUserId: actor.id,
          previousTechnicianId: target.assignedTechnicianId,
          newTechnicianId: technician.id
        }
      });

      await tx.requestStatusHistory.create({
        data: {
          requestId,
          actorUserId: actor.id,
          previousStatus: RequestStatus.APPROVED,
          newStatus: RequestStatus.ASSIGNED,
          note
        }
      });

      const row = await tx.maintenanceRequest.findUniqueOrThrow({
        where: { id: requestId },
        select: ADMIN_REQUEST_SELECT
      });

      return {
        previousTechnicianId: target.assignedTechnicianId,
        updated: row
      };
    },
    TX_OPTIONS
  );

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_ASSIGNED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousTechnicianId,
      newTechnicianId: technician.id,
      previousStatus: RequestStatus.APPROVED,
      newStatus: RequestStatus.ASSIGNED
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Reassigns a request currently in ASSIGNED or IN_PROGRESS status
 * to another active technician. Ensures exactly one active technician assignment exists
 * per request and records both assignment history and status history.
 */
export async function reassignTechnicianForRequest(
  actor: UserProfile,
  requestId: string,
  input: ReassignTechnicianInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);
  const technician = await getActiveTechnicianOrThrow(input.technicianId);
  const note = input.note ?? `Reassigned to technician ${technician.displayName}`;

  const { previousTechnicianId, previousStatus } = await prisma.$transaction(
    async (tx) => {
      await lockRequestRow(tx, requestId);
      const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);

      if (
        !REASSIGNABLE_REQUEST_STATUSES.includes(target.status) ||
        !target.assignedTechnicianId
      ) {
        throw new AppError(
          `Request can only be reassigned when status is ASSIGNED or IN_PROGRESS (current status: ${target.status})`,
          400,
          "INVALID_STATUS_TRANSITION"
        );
      }

      if (target.assignedTechnicianId === technician.id) {
        throw new AppError(
          "This technician is already assigned to the maintenance request",
          400,
          "INVALID_TECHNICIAN"
        );
      }

      const updatedResult = await tx.maintenanceRequest.updateMany({
        where: {
          id: requestId,
          status: target.status,
          assignedTechnicianId: target.assignedTechnicianId
        },
        data: {
          assignedTechnicianId: technician.id,
          status: RequestStatus.ASSIGNED
        }
      });

      if (updatedResult.count !== 1) {
        throw new AppError(
          "Request status or assignment changed concurrently. Please refresh and try again.",
          409,
          "CONCURRENT_MODIFICATION"
        );
      }

      await tx.assignmentHistory.create({
        data: {
          requestId,
          actorUserId: actor.id,
          previousTechnicianId: target.assignedTechnicianId,
          newTechnicianId: technician.id
        }
      });

      await tx.requestStatusHistory.create({
        data: {
          requestId,
          actorUserId: actor.id,
          previousStatus: target.status,
          newStatus: RequestStatus.ASSIGNED,
          note
        }
      });

      return {
        previousTechnicianId: target.assignedTechnicianId,
        previousStatus: target.status
      };
    },
    TX_OPTIONS
  );

  const updated = await prisma.maintenanceRequest.findUniqueOrThrow({
    where: { id: requestId },
    select: ADMIN_REQUEST_SELECT
  });

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_REASSIGNED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousTechnicianId,
      newTechnicianId: technician.id,
      previousStatus,
      newStatus: RequestStatus.ASSIGNED
    }
  });

  return toAdminMaintenanceRequestDto(updated);
}

/**
 * Technician action: Moves an ASSIGNED request to IN_PROGRESS.
 * Only the currently assigned technician may perform this action.
 * Uses a row-level lock (`FOR UPDATE`) plus a conditional update inside a transaction
 * to prevent concurrent, stale, or repeated updates from corrupting status or history.
 */
export async function startMaintenanceWork(
  actor: UserProfile,
  requestId: string,
  input?: StartMaintenanceWorkInput
): Promise<TechnicianMaintenanceRequestDto> {
  const note = input?.note ?? "Technician started maintenance work";

  const updated = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);
    assertTechnicianAssignment(actor, target);

    if (target.status !== RequestStatus.ASSIGNED) {
      throw new AppError(
        `Work can only be started when request status is ASSIGNED (current status: ${target.status})`,
        400,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        status: RequestStatus.ASSIGNED,
        assignedTechnicianId: actor.id
      },
      data: {
        status: RequestStatus.IN_PROGRESS
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status or assignment changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: RequestStatus.ASSIGNED,
        newStatus: RequestStatus.IN_PROGRESS,
        note
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: TECHNICIAN_REQUEST_SELECT
    });
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_WORK_STARTED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus: RequestStatus.ASSIGNED,
      newStatus: RequestStatus.IN_PROGRESS
    }
  });

  return toTechnicianMaintenanceRequestDto(updated);
}

/**
 * Technician action: Records resolution notes and marks an IN_PROGRESS request as RESOLVED.
 * Only the currently assigned technician may perform this action.
 * RESOLVED is the final successful state; once entered, the request becomes read-only.
 * Uses a row-level lock (`FOR UPDATE`) plus a conditional update inside a transaction
 * to prevent concurrent, stale, or repeated updates from corrupting status or history.
 */
export async function resolveMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  input: ResolveMaintenanceRequestInput
): Promise<TechnicianMaintenanceRequestDto> {
  const note = input.note ?? input.resolutionNotes;

  const updated = await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);
    const target = await getRequestAccessTargetInTxOrThrow(tx, requestId);
    assertTechnicianAssignment(actor, target);

    if (target.status !== RequestStatus.IN_PROGRESS) {
      throw new AppError(
        `Request can only be resolved when status is IN_PROGRESS (current status: ${target.status})`,
        400,
        "INVALID_STATUS_TRANSITION"
      );
    }

    const resolvedAt = new Date();

    const updatedResult = await tx.maintenanceRequest.updateMany({
      where: {
        id: requestId,
        status: RequestStatus.IN_PROGRESS,
        assignedTechnicianId: actor.id
      },
      data: {
        status: RequestStatus.RESOLVED,
        resolutionNotes: input.resolutionNotes,
        resolvedAt
      }
    });

    if (updatedResult.count !== 1) {
      throw new AppError(
        "Request status or assignment changed concurrently. Please refresh and try again.",
        409,
        "CONCURRENT_MODIFICATION"
      );
    }

    await tx.requestStatusHistory.create({
      data: {
        requestId,
        actorUserId: actor.id,
        previousStatus: RequestStatus.IN_PROGRESS,
        newStatus: RequestStatus.RESOLVED,
        note
      }
    });

    return tx.maintenanceRequest.findUniqueOrThrow({
      where: { id: requestId },
      select: TECHNICIAN_REQUEST_SELECT
    });
  }, TX_OPTIONS);

  await recordAuditLog({
    actorUserId: actor.id,
    action: "REQUEST_RESOLVED",
    targetType: "MaintenanceRequest",
    targetId: updated.id,
    metadata: {
      previousStatus: RequestStatus.IN_PROGRESS,
      newStatus: RequestStatus.RESOLVED
    }
  });

  return toTechnicianMaintenanceRequestDto(updated);
}

/**
 * Administrative action: Disabled post-resolution transition.
 * RESOLVED is the final successful state and becomes read-only; no further transition is permitted.
 */
export async function closeMaintenanceRequest(
  actor: UserProfile,
  requestId: string,
  _input?: CloseMaintenanceRequestInput
): Promise<AdminMaintenanceRequestDto> {
  assertAdminWorkflowAccess(actor);
  const target = await getRequestAccessTargetOrThrow(requestId);

  throw new AppError(
    target.status === RequestStatus.RESOLVED
      ? "Resolved requests are final and read-only; no post-resolution transition is permitted"
      : `Request cannot be closed when status is ${target.status}`,
    400,
    "INVALID_STATUS_TRANSITION"
  );
}


