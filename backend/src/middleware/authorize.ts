import { Request, Response, NextFunction } from "express";
import { AccountStatus, UserProfile, UserRole } from "@prisma/client";
import { AppError } from "./errorHandler.js";

/**
 * Extracts and validates the authenticated CampuFix UserProfile from the request.
 * Throws 401 if unauthenticated or 403 if the account is suspended.
 */
export function getAuthenticatedProfile(req: Request): UserProfile {
  const profile = req.userProfile;
  if (!profile) {
    throw new AppError("Authentication required", 401, "UNAUTHORIZED");
  }
  if (profile.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError("Your account has been suspended", 403, "ACCOUNT_SUSPENDED");
  }
  return profile;
}

/**
 * Role guard. Must run after `authenticate`. The role is read from the trusted
 * database profile (`req.userProfile`), never from the token or client input.
 */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      const profile = getAuthenticatedProfile(req);
      if (!roles.includes(profile.role)) {
        throw new AppError(
          "You do not have permission to perform this action",
          403,
          "FORBIDDEN"
        );
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

export const requireAdmin = requireRole(UserRole.ADMIN);
export const requireTechnician = requireRole(UserRole.TECHNICIAN);
export const requireStudent = requireRole(UserRole.STUDENT);
export const requireStaff = requireRole(UserRole.STAFF);
export const requireStudentOrStaff = requireRole(UserRole.STUDENT, UserRole.STAFF);

export function isRequesterRole(role: UserRole): boolean {
  return role === UserRole.STUDENT || role === UserRole.STAFF;
}

/**
 * Ensures the caller is either accessing their own user record or is an ADMIN.
 */
export function assertOwnAccountOrAdmin(actor: UserProfile, targetUserId: string): void {
  if (actor.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError("Your account has been suspended", 403, "ACCOUNT_SUSPENDED");
  }
  if (actor.role === UserRole.ADMIN) {
    return;
  }
  if (actor.id !== targetUserId) {
    throw new AppError(
      "You do not have permission to access another user's account",
      403,
      "FORBIDDEN"
    );
  }
}
