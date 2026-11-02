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

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000";

export async function checkHealth(): Promise<HealthResponse> {
  const response = await fetch(`${API_BASE_URL}/api/health`, {
    headers: {
      Accept: "application/json"
    }
  });

  if (!response.ok) {
    let errorMessage = `Server returned HTTP ${response.status}`;
    try {
      const errorJson = (await response.json()) as ApiError;
      if (errorJson.error?.message) {
        errorMessage = errorJson.error.message;
      }
    } catch {
      // Ignore JSON parse error on non-200 responses
    }
    throw new Error(errorMessage);
  }

  return response.json() as Promise<HealthResponse>;
}

