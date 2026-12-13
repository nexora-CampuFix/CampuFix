export interface HealthResponse {
  success: boolean;
  message: string;
  timestamp: string;
}

export async function getBackendHealth(): Promise<HealthResponse> {
  const apiUrl = import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");

  const response = await fetch(`${apiUrl}/api/health`);
  if (!response.ok) {
    throw new Error("Backend request failed");
  }

  return response.json() as Promise<HealthResponse>;
}
