export type UserRole = "STUDENT" | "STAFF" | "ADMIN" | "TECHNICIAN";
export type AccountStatus = "ACTIVE" | "SUSPENDED";

export interface UserProfile {
  id: string;
  authUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  expiresAt?: number;
}

export interface RegisterResponseData {
  profile: UserProfile;
  session: AuthSession | null;
  emailConfirmationRequired: boolean;
}

export interface LoginResponseData {
  profile: UserProfile;
  session: AuthSession;
}

export interface MeResponseData {
  user: UserProfile;
}

export interface InvitationItem {
  id: string;
  email: string;
  role: UserRole;
  status: "PENDING" | "ACCEPTED" | "REVOKED" | "EXPIRED";
  expiresAt: string;
  createdAt: string;
}

export interface CreateInvitationResponseData {
  invitation: InvitationItem;
  emailDelivery: "SENT" | "FAILED" | "NOT_CONFIGURED";
  inviteUrl?: string;
}


