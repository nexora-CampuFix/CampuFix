import { supabase } from "./supabase";
import type {
  AccountStatus,
  CreateInvitationResponseData,
  LoginResponseData,
  MeResponseData,
  RegisterResponseData,
  UserProfile,
  UserRole
} from "../types/auth";
import type {
  Block,
  Campus,
  Floor,
  MaintenanceCategory,
  Room,
  ValidatedLocationHierarchy
} from "../types/reference-data";
import type {
  AssignmentHistoryEntry,
  CreateMaintenanceRequestPayload,
  ListMaintenanceRequestsParams,
  MaintenanceRequestItem,
  PaginatedMaintenanceRequests,
  PaginationMeta,
  RequestPriority,
  StatusHistoryEntry
} from "../types/maintenance-request";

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

// ============================================================================
// Reference Data API (P06)
// ============================================================================

export async function fetchCampuses(includeInactive = false): Promise<Campus[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await apiRequest<{ campuses: Campus[] }>(
    `/api/v1/campuses${query}`
  );
  return data.campuses;
}

export async function fetchCampusBlocks(
  campusId: string,
  includeInactive = false
): Promise<Block[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await apiRequest<{ blocks: Block[] }>(
    `/api/v1/campuses/${encodeURIComponent(campusId)}/blocks${query}`
  );
  return data.blocks;
}

export async function fetchBlockFloors(
  blockId: string,
  includeInactive = false
): Promise<Floor[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await apiRequest<{ floors: Floor[] }>(
    `/api/v1/blocks/${encodeURIComponent(blockId)}/floors${query}`
  );
  return data.floors;
}

export async function fetchFloorRooms(
  floorId: string,
  includeInactive = false
): Promise<Room[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await apiRequest<{ rooms: Room[] }>(
    `/api/v1/floors/${encodeURIComponent(floorId)}/rooms${query}`
  );
  return data.rooms;
}

export async function fetchCategories(
  includeInactive = false
): Promise<MaintenanceCategory[]> {
  const query = includeInactive ? "?includeInactive=true" : "";
  const data = await apiRequest<{ categories: MaintenanceCategory[] }>(
    `/api/v1/categories${query}`
  );
  return data.categories;
}

export async function validateLocationSelection(input: {
  campusId: string;
  blockId?: string | null;
  floorId?: string | null;
  roomId?: string | null;
  additionalLocationDetails?: string | null;
}): Promise<{ valid: boolean; location: ValidatedLocationHierarchy }> {
  return apiRequest<{ valid: boolean; location: ValidatedLocationHierarchy }>(
    "/api/v1/locations/validate",
    {
      method: "POST",
      body: JSON.stringify(input)
    }
  );
}

// Admin Reference Data Management
export async function createCampusRecord(input: {
  name: string;
  code: string;
  isActive?: boolean;
}): Promise<Campus> {
  const data = await apiRequest<{ campus: Campus }>("/api/v1/campuses", {
    method: "POST",
    body: JSON.stringify(input)
  });
  return data.campus;
}

export async function updateCampusRecord(
  campusId: string,
  input: { name?: string; code?: string; isActive?: boolean }
): Promise<Campus> {
  const data = await apiRequest<{ campus: Campus }>(
    `/api/v1/campuses/${encodeURIComponent(campusId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input)
    }
  );
  return data.campus;
}

export async function createBlockRecord(
  campusId: string,
  input: { name: string; isActive?: boolean }
): Promise<Block> {
  const data = await apiRequest<{ block: Block }>(
    `/api/v1/campuses/${encodeURIComponent(campusId)}/blocks`,
    {
      method: "POST",
      body: JSON.stringify(input)
    }
  );
  return data.block;
}

export async function updateBlockRecord(
  blockId: string,
  input: { name?: string; isActive?: boolean }
): Promise<Block> {
  const data = await apiRequest<{ block: Block }>(
    `/api/v1/blocks/${encodeURIComponent(blockId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input)
    }
  );
  return data.block;
}

export async function createFloorRecord(
  blockId: string,
  input: { name: string; isActive?: boolean }
): Promise<Floor> {
  const data = await apiRequest<{ floor: Floor }>(
    `/api/v1/blocks/${encodeURIComponent(blockId)}/floors`,
    {
      method: "POST",
      body: JSON.stringify(input)
    }
  );
  return data.floor;
}

export async function updateFloorRecord(
  floorId: string,
  input: { name?: string; isActive?: boolean }
): Promise<Floor> {
  const data = await apiRequest<{ floor: Floor }>(
    `/api/v1/floors/${encodeURIComponent(floorId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input)
    }
  );
  return data.floor;
}

export async function createRoomRecord(
  floorId: string,
  input: { name: string; isActive?: boolean }
): Promise<Room> {
  const data = await apiRequest<{ room: Room }>(
    `/api/v1/floors/${encodeURIComponent(floorId)}/rooms`,
    {
      method: "POST",
      body: JSON.stringify(input)
    }
  );
  return data.room;
}

export async function updateRoomRecord(
  roomId: string,
  input: { name?: string; isActive?: boolean }
): Promise<Room> {
  const data = await apiRequest<{ room: Room }>(
    `/api/v1/rooms/${encodeURIComponent(roomId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input)
    }
  );
  return data.room;
}

export async function createCategoryRecord(input: {
  name: string;
  description?: string | null;
  isActive?: boolean;
}): Promise<MaintenanceCategory> {
  const data = await apiRequest<{ category: MaintenanceCategory }>(
    "/api/v1/categories",
    {
      method: "POST",
      body: JSON.stringify(input)
    }
  );
  return data.category;
}

export async function updateCategoryRecord(
  categoryId: string,
  input: { name?: string; description?: string | null; isActive?: boolean }
): Promise<MaintenanceCategory> {
  const data = await apiRequest<{ category: MaintenanceCategory }>(
    `/api/v1/categories/${encodeURIComponent(categoryId)}`,
    {
      method: "PATCH",
      body: JSON.stringify(input)
    }
  );
  return data.category;
}

// ============================================================================
// Maintenance Requests API (P07)
// ============================================================================

export async function fetchMaintenanceRequests(
  params: ListMaintenanceRequestsParams = {}
): Promise<PaginatedMaintenanceRequests> {
  const token = await getAccessToken();
  const searchParams = new URLSearchParams();

  if (params.status) searchParams.set("status", params.status);
  if (params.priority) searchParams.set("priority", params.priority);
  if (params.campusId) searchParams.set("campusId", params.campusId);
  if (params.categoryId) searchParams.set("categoryId", params.categoryId);
  if (params.search && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params.page) searchParams.set("page", String(params.page));
  if (params.limit) searchParams.set("limit", String(params.limit));

  const queryString = searchParams.toString();
  const url = `${API_BASE_URL}/api/v1/requests${
    queryString ? `?${queryString}` : ""
  }`;

  const headers = new Headers({ Accept: "application/json" });
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, {
    method: "GET",
    headers
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as {
    data: { requests: MaintenanceRequestItem[] };
    meta: PaginationMeta;
  };

  return {
    requests: json.data.requests,
    meta: json.meta
  };
}

export async function createMaintenanceRequest(
  payload: CreateMaintenanceRequestPayload
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    "/api/v1/requests",
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function fetchMaintenanceRequestById(
  requestId: string
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}`,
    {
      method: "GET"
    }
  );
  return data.request;
}

export async function cancelMaintenanceRequest(
  requestId: string,
  note?: string | null
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/cancel`,
    {
      method: "POST",
      body: JSON.stringify(note ? { note } : {})
    }
  );
  return data.request;
}

export async function fetchMaintenanceRequestStatusHistory(
  requestId: string
): Promise<StatusHistoryEntry[]> {
  const data = await apiRequest<{ statusHistory: StatusHistoryEntry[] }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/status-history`,
    {
      method: "GET"
    }
  );
  return data.statusHistory;
}

export async function fetchMaintenanceRequestAssignmentHistory(
  requestId: string
): Promise<AssignmentHistoryEntry[]> {
  const data = await apiRequest<{ assignmentHistory: AssignmentHistoryEntry[] }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/assignment-history`,
    {
      method: "GET"
    }
  );
  return data.assignmentHistory;
}

// ============================================================================
// Request Workflow API (P08 & P09)
// ============================================================================

export async function reviewMaintenanceRequest(
  requestId: string,
  payload: { note?: string | null } = {}
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/review`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function approveMaintenanceRequest(
  requestId: string,
  payload: { note?: string | null; priority?: RequestPriority } = {}
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/approve`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function rejectMaintenanceRequest(
  requestId: string,
  payload: { note?: string | null; reason?: string | null } = {}
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/reject`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function updateMaintenanceRequestPriority(
  requestId: string,
  priority: RequestPriority
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/priority`,
    {
      method: "PATCH",
      body: JSON.stringify({ priority })
    }
  );
  return data.request;
}

export async function assignTechnicianToRequest(
  requestId: string,
  payload: { technicianId: string; note?: string | null }
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/assign`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function reassignTechnicianForRequest(
  requestId: string,
  payload: { technicianId: string; note?: string | null }
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/reassign`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function startMaintenanceWork(
  requestId: string,
  payload: { note?: string | null } = {}
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/start`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function resolveMaintenanceRequest(
  requestId: string,
  payload: { resolutionNotes: string; note?: string | null }
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/resolve`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

export async function closeMaintenanceRequest(
  requestId: string,
  payload: { note?: string | null } = {}
): Promise<MaintenanceRequestItem> {
  const data = await apiRequest<{ request: MaintenanceRequestItem }>(
    `/api/v1/requests/${encodeURIComponent(requestId)}/close`,
    {
      method: "POST",
      body: JSON.stringify(payload)
    }
  );
  return data.request;
}

// ============================================================================
// Users & Technician Invitations API (P04, P05 & P09)
// ============================================================================

export async function updateOwnProfileDisplayName(
  displayName: string
): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>("/api/v1/users/me", {
    method: "PATCH",
    body: JSON.stringify({ displayName })
  });
  return data.user;
}

export async function fetchUsers(params: {
  role?: UserRole;
  accountStatus?: AccountStatus;
  search?: string;
  page?: number;
  limit?: number;
} = {}): Promise<{ users: UserProfile[]; meta: PaginationMeta }> {
  const token = await getAccessToken();
  const searchParams = new URLSearchParams();
  if (params.role) searchParams.set("role", params.role);
  if (params.accountStatus) searchParams.set("accountStatus", params.accountStatus);
  if (params.search && params.search.trim()) {
    searchParams.set("search", params.search.trim());
  }
  if (params.page) searchParams.set("page", String(params.page));
  if (params.limit) searchParams.set("limit", String(params.limit));

  const queryString = searchParams.toString();
  const url = `${API_BASE_URL}/api/v1/users${
    queryString ? `?${queryString}` : ""
  }`;

  const headers = new Headers({ Accept: "application/json" });
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(url, {
    method: "GET",
    headers
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const json = (await response.json()) as {
    data: { users: UserProfile[] };
    meta: PaginationMeta;
  };

  return {
    users: json.data.users,
    meta: json.meta
  };
}

export async function updateUserAccountStatus(
  userId: string,
  accountStatus: AccountStatus
): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>(
    `/api/v1/users/${encodeURIComponent(userId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ accountStatus })
    }
  );
  return data.user;
}

export async function createTechnicianInvitation(
  email: string
): Promise<CreateInvitationResponseData> {
  return apiRequest<CreateInvitationResponseData>("/api/v1/admin/invitations", {
    method: "POST",
    body: JSON.stringify({ email })
  });
}

export async function validateInvitationToken(
  token: string
): Promise<{ email: string; role: UserRole }> {
  return apiRequest<{ email: string; role: UserRole }>(
    `/api/v1/auth/invitations/validate?token=${encodeURIComponent(token)}`,
    {
      method: "GET"
    },
    null
  );
}

export async function acceptTechnicianInvitation(input: {
  token: string;
  password: string;
  displayName?: string;
}): Promise<UserProfile> {
  const data = await apiRequest<{ user: UserProfile }>(
    "/api/v1/auth/invitations/accept",
    {
      method: "POST",
      body: JSON.stringify(input)
    },
    null
  );
  return data.user;
}


