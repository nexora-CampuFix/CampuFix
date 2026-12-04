export interface UserProfile {
  email: string;
  displayName: string;
  role: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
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
    const message =
      isRecord(payload) &&
      isRecord(payload.error) &&
      typeof payload.error.message === "string"
        ? payload.error.message
        : `The profile request failed (${response.status}).`;
    throw new Error(message);
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !isRecord(payload.data.user) ||
    typeof payload.data.user.email !== "string" ||
    typeof payload.data.user.displayName !== "string" ||
    typeof payload.data.user.role !== "string"
  ) {
    throw new Error("The profile service returned an invalid response.");
  }

  return {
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
