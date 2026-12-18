import { getApiErrorMessage, isRecord } from "../../../lib/api";
import type { UserRole } from "../../profile/types";

export type ManagedAccountStatus = "ACTIVE" | "SUSPENDED";

export interface ManagedUser {
  id: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: ManagedAccountStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUsersListQuery {
  page: number;
  limit: number;
  search?: string;
  role?: UserRole;
  accountStatus?: ManagedAccountStatus;
}

export interface InvitationResult {
  invitation: {
    id: string;
    email: string;
    role: "ADMIN" | "TECHNICIAN";
    status: "PENDING" | "ACCEPTED" | "REVOKED";
    expiresAt: string;
    createdAt: string;
  };
  emailDelivery: "SENT" | "FAILED" | "NOT_CONFIGURED";
  inviteUrl?: string;
}

export class AdminUsersApiError extends Error {
  readonly status?: number;
  readonly code?: string;

  constructor(message: string, options?: { status?: number; code?: string }) {
    super(message);
    this.name = "AdminUsersApiError";
    this.status = options?.status;
    this.code = options?.code;
  }
}

const roles = ["STUDENT", "STAFF", "ADMIN", "TECHNICIAN"] as const;
const accountStatuses = ["ACTIVE", "SUSPENDED"] as const;

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

function isManagedUser(value: unknown): value is ManagedUser {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.email === "string" &&
    typeof value.displayName === "string" &&
    typeof value.role === "string" &&
    roles.includes(value.role as UserRole) &&
    typeof value.accountStatus === "string" &&
    accountStatuses.includes(value.accountStatus as ManagedAccountStatus) &&
    typeof value.createdAt === "string" &&
    typeof value.updatedAt === "string"
  );
}

function toManagedUser(value: ManagedUser): ManagedUser {
  return {
    id: value.id,
    email: value.email,
    displayName: value.displayName,
    role: value.role,
    accountStatus: value.accountStatus,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
  };
}

async function parseJson(response: Response, fallback: string): Promise<unknown> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AdminUsersApiError(
      response.ok ? "The account service returned an invalid response." : `${fallback} (${response.status}).`,
      { status: response.status },
    );
  }

  if (!response.ok) {
    const code =
      isRecord(payload) && isRecord(payload.error) && typeof payload.error.code === "string"
        ? payload.error.code
        : undefined;
    throw new AdminUsersApiError(
      getApiErrorMessage(payload, `${fallback} (${response.status}).`),
      { status: response.status, code },
    );
  }
  return payload;
}

export async function listAdminUsers(
  accessToken: string,
  query: AdminUsersListQuery,
  signal?: AbortSignal,
): Promise<{ users: ManagedUser[]; meta: { page: number; limit: number; total: number; totalPages: number } }> {
  const params = new URLSearchParams({ page: String(query.page), limit: String(query.limit) });
  if (query.search?.trim()) params.set("search", query.search.trim());
  if (query.role) params.set("role", query.role);
  if (query.accountStatus) params.set("accountStatus", query.accountStatus);
  const response = await fetch(`${getApiBaseUrl()}/api/v1/users?${params.toString()}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  const payload = await parseJson(response, "The account list failed to load");
  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data.users) ||
    !payload.data.users.every(isManagedUser) ||
    !isRecord(payload.meta) ||
    typeof payload.meta.page !== "number" ||
    typeof payload.meta.limit !== "number" ||
    typeof payload.meta.total !== "number" ||
    typeof payload.meta.totalPages !== "number"
  ) {
    throw new AdminUsersApiError("The account service returned an invalid response.");
  }
  return {
    users: payload.data.users.map(toManagedUser),
    meta: {
      page: payload.meta.page,
      limit: payload.meta.limit,
      total: payload.meta.total,
      totalPages: payload.meta.totalPages,
    },
  };
}

export async function updateManagedUserStatus(
  accessToken: string,
  userId: string,
  accountStatus: ManagedAccountStatus,
): Promise<ManagedUser> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/users/${encodeURIComponent(userId)}/status`, {
    method: "PATCH",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ accountStatus }),
  });
  const payload = await parseJson(response, "The account status update failed");
  if (!isRecord(payload) || !isRecord(payload.data) || !isManagedUser(payload.data.user)) {
    throw new AdminUsersApiError("The account service returned an invalid response.");
  }
  return toManagedUser(payload.data.user);
}

export async function createAdminInvitation(
  accessToken: string,
  email: string,
  role: "ADMIN" | "TECHNICIAN",
): Promise<InvitationResult> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/admin/invitations`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: email.trim(), role }),
  });
  const payload = await parseJson(response, "The invitation could not be created");
  if (
    !isRecord(payload) || !isRecord(payload.data) ||
    !isRecord(payload.data.invitation) ||
    typeof payload.data.invitation.id !== "string" ||
    typeof payload.data.invitation.email !== "string" ||
    (payload.data.invitation.role !== "ADMIN" && payload.data.invitation.role !== "TECHNICIAN") ||
    (payload.data.invitation.status !== "PENDING" && payload.data.invitation.status !== "ACCEPTED" && payload.data.invitation.status !== "REVOKED") ||
    typeof payload.data.invitation.expiresAt !== "string" ||
    typeof payload.data.invitation.createdAt !== "string" ||
    (payload.data.emailDelivery !== "SENT" && payload.data.emailDelivery !== "FAILED" && payload.data.emailDelivery !== "NOT_CONFIGURED") ||
    (payload.data.inviteUrl !== undefined && typeof payload.data.inviteUrl !== "string")
  ) {
    throw new AdminUsersApiError("The invitation service returned an invalid response.");
  }
  return {
    invitation: {
      id: payload.data.invitation.id,
      email: payload.data.invitation.email,
      role: payload.data.invitation.role,
      status: payload.data.invitation.status,
      expiresAt: payload.data.invitation.expiresAt,
      createdAt: payload.data.invitation.createdAt,
    },
    emailDelivery: payload.data.emailDelivery,
    ...(typeof payload.data.inviteUrl === "string" ? { inviteUrl: payload.data.inviteUrl } : {}),
  };
}
