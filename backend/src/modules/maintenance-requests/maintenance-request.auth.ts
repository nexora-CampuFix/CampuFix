import { AccountStatus, Prisma, UserProfile, UserRole } from "@prisma/client";
import { AppError } from "../../middleware/errorHandler.js";
import { isRequesterRole } from "../../middleware/authorize.js";

export interface RequestAccessTarget {
  id?: string;
  requesterId: string;
  assignedTechnicianId: string | null;
}

function assertActiveActor(actor: UserProfile): void {
  if (!actor) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  if (actor.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError("Your account has been suspended", 403, "ACCOUNT_SUSPENDED");
  }
}

/**
 * Enforces that only an active STUDENT_STAFF user can submit a maintenance request.
 */
export function assertCanCreateRequest(actor: UserProfile): void {
  assertActiveActor(actor);

  if (!isRequesterRole(actor.role)) {
    throw new AppError(
      "Only students and staff can submit maintenance requests",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Enforces that only an active STUDENT or STAFF user can invoke requester cancellation.
 * Checked before loading any request so non-requester roles cannot probe request identifiers.
 */
export function assertCanCancelRequest(actor: UserProfile): void {
  assertActiveActor(actor);

  if (!isRequesterRole(actor.role)) {
    throw new AppError(
      "Only the original student or staff requester can cancel a maintenance request",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Enforces that only an active ADMIN user can perform administrative workflow actions
 * (review, approve, reject, set priority, assign, reassign, close).
 */
export function assertAdminWorkflowAccess(actor: UserProfile): void {
  assertActiveActor(actor);

  if (actor.role !== UserRole.ADMIN) {
    throw new AppError(
      "Only administrators can perform this workflow action",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Enforces that a STUDENT_STAFF user owns the given maintenance request
 * (or that the caller is an ADMIN when allowAdmin is true).
 */
export function assertRequestOwnership(
  actor: UserProfile,
  request: Pick<RequestAccessTarget, "requesterId">,
  options: { allowAdmin?: boolean } = { allowAdmin: false }
): void {
  assertActiveActor(actor);

  if (options.allowAdmin && actor.role === UserRole.ADMIN) {
    return;
  }

  if (!isRequesterRole(actor.role) || actor.id !== request.requesterId) {
    throw new AppError(
      "You do not have permission to access this maintenance request",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Enforces that the caller is a TECHNICIAN and is the currently assigned technician
 * for the given maintenance request.
 */
export function assertTechnicianAssignment(
  actor: UserProfile,
  request: Pick<RequestAccessTarget, "assignedTechnicianId">
): void {
  assertActiveActor(actor);

  if (actor.role !== UserRole.TECHNICIAN) {
    throw new AppError(
      "Only an assigned technician can perform this action",
      403,
      "FORBIDDEN"
    );
  }

  if (!request.assignedTechnicianId || request.assignedTechnicianId !== actor.id) {
    throw new AppError(
      "You are not assigned to this maintenance request",
      403,
      "FORBIDDEN"
    );
  }
}

/**
 * Enforces role-specific read access to a maintenance request:
 * - ADMIN: any request
 * - STUDENT_STAFF: own requests only (`requesterId === actor.id`)
 * - TECHNICIAN: assigned requests only (`assignedTechnicianId === actor.id`)
 */
export function assertRequestReadAccess(
  actor: UserProfile,
  request: RequestAccessTarget
): void {
  assertActiveActor(actor);

  if (actor.role === UserRole.ADMIN) {
    return;
  }

  if (isRequesterRole(actor.role)) {
    assertRequestOwnership(actor, request);
    return;
  }

  if (actor.role === UserRole.TECHNICIAN) {
    assertTechnicianAssignment(actor, request);
    return;
  }

  throw new AppError(
    "You do not have permission to access this maintenance request",
    403,
    "FORBIDDEN"
  );
}

/**
 * Builds the Prisma `where` clause for listing maintenance requests based on the
 * caller's role and optional search term.
 * - TECHNICIAN searches never match reporter name/email so search cannot be used
 *   as an oracle to infer reporter identity.
 */
export function buildRequestAccessWhere(
  actor: UserProfile,
  search?: string
): Prisma.MaintenanceRequestWhereInput {
  assertActiveActor(actor);

  const trimmedSearch = search?.trim();

  if (actor.role === UserRole.ADMIN) {
    if (!trimmedSearch) {
      return {};
    }
    return {
      OR: [
        { requestNumber: { contains: trimmedSearch, mode: "insensitive" } },
        { title: { contains: trimmedSearch, mode: "insensitive" } },
        { description: { contains: trimmedSearch, mode: "insensitive" } },
        { additionalLocationDetails: { contains: trimmedSearch, mode: "insensitive" } },
        { requester: { displayName: { contains: trimmedSearch, mode: "insensitive" } } },
        { requester: { email: { contains: trimmedSearch, mode: "insensitive" } } }
      ]
    };
  }

  if (isRequesterRole(actor.role)) {
    const base: Prisma.MaintenanceRequestWhereInput = {
      requesterId: actor.id
    };
    if (trimmedSearch) {
      base.OR = [
        { requestNumber: { contains: trimmedSearch, mode: "insensitive" } },
        { title: { contains: trimmedSearch, mode: "insensitive" } },
        { description: { contains: trimmedSearch, mode: "insensitive" } },
        { additionalLocationDetails: { contains: trimmedSearch, mode: "insensitive" } }
      ];
    }
    return base;
  }

  if (actor.role === UserRole.TECHNICIAN) {
    const base: Prisma.MaintenanceRequestWhereInput = {
      assignedTechnicianId: actor.id
    };
    if (trimmedSearch) {
      base.OR = [
        { requestNumber: { contains: trimmedSearch, mode: "insensitive" } },
        { title: { contains: trimmedSearch, mode: "insensitive" } },
        { description: { contains: trimmedSearch, mode: "insensitive" } },
        { additionalLocationDetails: { contains: trimmedSearch, mode: "insensitive" } }
      ];
    }
    return base;
  }

  throw new AppError("Unauthorized role", 403, "FORBIDDEN");
}

