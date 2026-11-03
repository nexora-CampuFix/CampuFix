import { supabase } from "./supabase";
import type {
  UserProfile,
  RegisterResponseData,
  LoginResponseData,
  MeResponseData
} from "../types/auth";

export interface HealthResponse {
  status: string;
  success?: boolean;
  message: string;
  timestamp: string;
  service?: string;
  data?: {
    status: string;
    uptime?: number;
  };
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}

export class ApiClientError extends Error {
  public status: number;
  public code: string;

  constructor(message: string, status: number, code = "API_ERROR") {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  let errorMessage = `Server returned HTTP ${response.status}`;
  let errorCode = "API_ERROR";

  try {
    const errorJson = (await response.json()) as ApiErrorResponse;
    if (errorJson.error?.message) {
      errorMessage = errorJson.error.message;
    }
    if (errorJson.error?.code) {
      errorCode = errorJson.error.code;
    }
  } catch {
    // Ignore JSON parse error on non-JSON responses
  }

  return new ApiClientError(errorMessage, response.status, errorCode);
}

export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  customToken?: string | null
): Promise<T> {
  const token = customToken !== undefined ? customToken : await getAccessToken();

  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as { data: T };
  return json.data;
}

export async function checkHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/health`, {
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return response.json() as Promise<HealthResponse>;
}

export async function registerAccount(input: {
  email: string;
  password: string;
  displayName?: string;
}): Promise<RegisterResponseData> {
  return apiRequest<RegisterResponseData>(
    "/api/v1/auth/register",
    {
      method: "POST",
      body: JSON.stringify(input)
    },
    null
  );
}

export async function loginAccount(input: {
  email: string;
  password: string;
}): Promise<LoginResponseData> {
  return apiRequest<LoginResponseData>(
    "/api/v1/auth/login",
    {
      method: "POST",
      body: JSON.stringify(input)
    },
    null
  );
}

export async function fetchAuthenticatedProfile(
  explicitToken?: string
): Promise<UserProfile> {
  const data = await apiRequest<MeResponseData>(
    "/api/v1/auth/me",
    {
      method: "GET"
    },
    explicitToken
  );
  return data.user;
}
