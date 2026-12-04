import { AccountStatus, Prisma, UserProfile, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import { assertOwnAccountOrAdmin } from "../../middleware/authorize.js";
import { recordAuditLog } from "../audit/audit.service.js";
import {
  toSelectedUserProfileDto,
  USER_PROFILE_SELECT,
  UserProfileDto
} from "./user.dto.js";
import {
  ListUsersQuery,
  UpdateOwnProfileInput,
  UpdateUserStatusInput
} from "./user.schema.js";

export interface PaginatedUsersResult {
  users: UserProfileDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function listUsers(query: ListUsersQuery): Promise<PaginatedUsersResult> {
  const where: Prisma.UserProfileWhereInput = {};

  if (query.role) {
    where.role = query.role;
  }

  if (query.accountStatus) {
    where.accountStatus = query.accountStatus;
  }

  if (query.search && query.search.length > 0) {
    where.OR = [
      { email: { contains: query.search, mode: "insensitive" } },
      { displayName: { contains: query.search, mode: "insensitive" } }
    ];
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total] = await Promise.all([
    prisma.userProfile.findMany({
      where,
      select: USER_PROFILE_SELECT,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.userProfile.count({ where })
  ]);

  return {
    users: rows.map(toSelectedUserProfileDto),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

export async function getUserByIdForActor(
  actor: UserProfile,
  targetUserId: string
): Promise<UserProfileDto> {
  assertOwnAccountOrAdmin(actor, targetUserId);

  const profile = await prisma.userProfile.findUnique({
    where: { id: targetUserId },
    select: USER_PROFILE_SELECT
  });

  if (!profile) {
    throw new AppError("User profile not found", 404, "USER_NOT_FOUND");
  }

  return toSelectedUserProfileDto(profile);
}

export async function updateOwnProfile(
  actor: UserProfile,
  input: UpdateOwnProfileInput
): Promise<UserProfileDto> {
  if (actor.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError("Your account has been suspended", 403, "ACCOUNT_SUSPENDED");
  }

  const updated = await prisma.userProfile.update({
    where: { id: actor.id },
    data: {
      displayName: input.displayName.trim()
    },
    select: USER_PROFILE_SELECT
  });

  await recordAuditLog({
    actorUserId: actor.id,
    action: "USER_PROFILE_UPDATED",
    targetType: "UserProfile",
    targetId: actor.id,
    metadata: {
      displayName: updated.displayName
    }
  });

  return toSelectedUserProfileDto(updated);
}

/**
 * Updates a user's account status (ACTIVE / SUSPENDED).
 * - Requires ADMIN role.
 * - Cannot suspend own account.
 * - Cannot suspend the last active ADMIN account.
 * - Preserves all historical records (requests, status history, assignment history, audit logs).
 */
export async function updateUserAccountStatus(
  actor: UserProfile,
  targetUserId: string,
  input: UpdateUserStatusInput
): Promise<UserProfileDto> {
  if (actor.role !== UserRole.ADMIN) {
    throw new AppError(
      "You do not have permission to manage user accounts",
      403,
      "FORBIDDEN"
    );
  }

  if (actor.id === targetUserId && input.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError(
      "Administrators cannot suspend their own account",
      400,
      "CANNOT_SUSPEND_SELF"
    );
  }

  const target = await prisma.userProfile.findUnique({
    where: { id: targetUserId },
    select: USER_PROFILE_SELECT
  });

  if (!target) {
    throw new AppError("User profile not found", 404, "USER_NOT_FOUND");
  }

  if (
    target.role === UserRole.ADMIN &&
    target.accountStatus === AccountStatus.ACTIVE &&
    input.accountStatus === AccountStatus.SUSPENDED
  ) {
    const activeAdminCount = await prisma.userProfile.count({
      where: {
        role: UserRole.ADMIN,
        accountStatus: AccountStatus.ACTIVE
      }
    });
    if (activeAdminCount <= 1) {
      throw new AppError(
        "Cannot suspend the last active administrator account",
        400,
        "LAST_ADMIN_REQUIRED"
      );
    }
  }

  const previousStatus = target.accountStatus;

  const updated = await prisma.userProfile.update({
    where: { id: targetUserId },
    data: {
      accountStatus: input.accountStatus
    },
    select: USER_PROFILE_SELECT
  });

  await recordAuditLog({
    actorUserId: actor.id,
    action:
      input.accountStatus === AccountStatus.SUSPENDED
        ? "USER_SUSPENDED"
        : "USER_ACTIVATED",
    targetType: "UserProfile",
    targetId: targetUserId,
    metadata: {
      email: target.email,
      role: target.role,
      previousStatus,
      newStatus: updated.accountStatus
    }
  });

  return toSelectedUserProfileDto(updated);
}

