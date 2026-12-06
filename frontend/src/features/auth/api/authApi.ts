import type { RegistrationCredentials, RegistrationResult } from "../types";
import { getApiErrorMessage, isRecord } from "../../../lib/api";

export async function registerAccount(
  credentials: RegistrationCredentials,
): Promise<RegistrationResult> {
  const response = await fetch("/api/v1/auth/register", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(credentials),
  });
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) {
    if (!response.ok) {
      throw new Error(`Registration failed (${response.status}).`);
    }
    throw new Error("The registration service returned an invalid response.");
  }
  const payload: unknown = await response.json();

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, `Registration failed (${response.status}).`),
    );
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    typeof payload.data.emailConfirmationRequired !== "boolean"
  ) {
    throw new Error("The registration service returned an invalid response.");
  }

  return {
    emailConfirmationRequired: payload.data.emailConfirmationRequired,
  };
}
