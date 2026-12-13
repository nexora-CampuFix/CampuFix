import { approvedRoles, type UserProfile, type UserRole } from "../types";
import { getApiErrorMessage, isRecord } from "../../../lib/api";

export { approvedRoles };
export type { UserProfile, UserRole };

function isUserRole(value: unknown): value is UserRole {
  return approvedRoles.some((role) => role === value);
}

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

async function requestProfile(
  accessToken: string,
  method: "GET" | "PATCH",
  displayName?: string,
): Promise<UserProfile> {
  const response = await fetch(`${getApiBaseUrl()}/api/v1/users/me`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(displayName === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(displayName === undefined
      ? {}
      : { body: JSON.stringify({ displayName }) }),
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error(`The profile request failed (${response.status}).`);
    }
    throw new Error("The profile service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `The profile request failed (${response.status}).`),
    );
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !isRecord(payload.data.user) ||
    typeof payload.data.user.id !== "string" ||
    typeof payload.data.user.email !== "string" ||
    typeof payload.data.user.displayName !== "string" ||
    !isUserRole(payload.data.user.role)
  ) {
    throw new Error("The profile service returned an invalid response.");
  }

  return {
    id: payload.data.user.id,
    email: payload.data.user.email,
    displayName: payload.data.user.displayName,
    role: payload.data.user.role,
  };
}

export function getCurrentProfile(accessToken: string): Promise<UserProfile> {
  return requestProfile(accessToken, "GET");
}

export function updateCurrentProfile(
  accessToken: string,
  displayName: string,
): Promise<UserProfile> {
  return requestProfile(accessToken, "PATCH", displayName);
}
