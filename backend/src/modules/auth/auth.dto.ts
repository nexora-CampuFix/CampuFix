import { UserProfile, UserRole, AccountStatus } from "@prisma/client";

export interface UserProfileDto {
  id: string;
  authUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export function toUserProfileDto(profile: UserProfile): UserProfileDto {
  return {
    id: profile.id,
    authUserId: profile.authUserId,
    email: profile.email,
    displayName: profile.displayName,
    role: profile.role,
    accountStatus: profile.accountStatus,
    createdAt: profile.createdAt.toISOString(),
    updatedAt: profile.updatedAt.toISOString()
  };
}

