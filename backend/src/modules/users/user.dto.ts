import { AccountStatus, UserProfile, UserRole } from "@prisma/client";
import { toUserProfileDto, UserProfileDto } from "../auth/auth.dto.js";

export { toUserProfileDto, type UserProfileDto };

/**
 * Reporter identity summary — strictly for ADMIN (and own STUDENT_STAFF) DTOs.
 * Must NEVER be included in TECHNICIAN DTOs.
 */
export interface ReporterIdentityDto {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}

/**
 * Minimal technician summary safe for all roles (does not expose authUserId or account email to students if not needed).
 */
export interface TechnicianSummaryDto {
  id: string;
  displayName: string;
}

export function toReporterIdentityDto(profile: {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
}): ReporterIdentityDto {
  return {
    id: profile.id,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role
  };
}

export function toTechnicianSummaryDto(profile: {
  id: string;
  displayName: string;
}): TechnicianSummaryDto {
  return {
    id: profile.id,
    displayName: profile.displayName
  };
}

export const USER_PROFILE_SELECT = {
  id: true,
  authUserId: true,
  email: true,
  displayName: true,
  role: true,
  accountStatus: true,
  createdAt: true,
  updatedAt: true
} as const;

export type SelectedUserProfile = Pick<
  UserProfile,
  | "id"
  | "authUserId"
  | "email"
  | "displayName"
  | "role"
  | "accountStatus"
  | "createdAt"
  | "updatedAt"
>;

export function toSelectedUserProfileDto(profile: SelectedUserProfile): UserProfileDto {
  return {
    id: profile.id,
    authUserId: profile.authUserId,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role as UserRole,
    accountStatus: profile.accountStatus as AccountStatus,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}

