import { getApiErrorMessage, isRecord } from "../../../lib/api";

export interface RequestCategoryOption {
  id: string;
  name: string;
  description: string | null;
  isActive: boolean;
}

export interface RequestCampusOption {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

export interface RequestBlockOption {
  id: string;
  campusId: string;
  name: string;
  isActive: boolean;
}

export interface RequestFloorOption {
  id: string;
  blockId: string;
  name: string;
  isActive: boolean;
}

export interface RequestRoomOption {
  id: string;
  floorId: string;
  name: string;
  isActive: boolean;
}

function getApiBaseUrl(): string {
  return import.meta.env.DEV
    ? ""
    : (import.meta.env.VITE_API_BASE_URL || "http://localhost:5000");
}

function isOption(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.isActive === "boolean"
  );
}

async function getOptions<T extends { isActive: boolean }>(
  path: string,
  collection: string,
  accessToken: string,
  isValid: (item: unknown) => item is T,
  signal?: AbortSignal,
): Promise<T[]> {
  const response = await fetch(getApiBaseUrl() + path, {
    headers: { Authorization: "Bearer " + accessToken },
    signal,
  });

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) {
      throw new Error("The reference data request failed (" + response.status + ").");
    }
    throw new Error("The reference data service returned an invalid response.");
  }

  if (!response.ok) {
    throw new Error(
      getApiErrorMessage(payload, "The reference data request failed (" + response.status + ")."),
    );
  }

  if (
    !isRecord(payload) ||
    !isRecord(payload.data) ||
    !Array.isArray(payload.data[collection]) ||
    !payload.data[collection].every(isValid)
  ) {
    throw new Error("The reference data service returned an invalid response.");
  }

  return payload.data[collection].filter((item) => item.isActive);
}

function isCategoryOption(value: unknown): value is RequestCategoryOption {
  return (
    isOption(value) &&
    (value.description === null || typeof value.description === "string")
  );
}

function isCampusOption(value: unknown): value is RequestCampusOption {
  return isOption(value) && typeof value.code === "string";
}

function isBlockOption(value: unknown): value is RequestBlockOption {
  return isOption(value) && typeof value.campusId === "string";
}

function isFloorOption(value: unknown): value is RequestFloorOption {
  return isOption(value) && typeof value.blockId === "string";
}

function isRoomOption(value: unknown): value is RequestRoomOption {
  return isOption(value) && typeof value.floorId === "string";
}

export function listRequestCategories(
  accessToken: string,
  signal?: AbortSignal,
): Promise<RequestCategoryOption[]> {
  return getOptions("/api/v1/categories", "categories", accessToken, isCategoryOption, signal);
}

export function listRequestCampuses(
  accessToken: string,
  signal?: AbortSignal,
): Promise<RequestCampusOption[]> {
  return getOptions("/api/v1/campuses", "campuses", accessToken, isCampusOption, signal);
}

export function listRequestBlocks(
  accessToken: string,
  campusId: string,
  signal?: AbortSignal,
): Promise<RequestBlockOption[]> {
  return getOptions(
    "/api/v1/campuses/" + encodeURIComponent(campusId) + "/blocks",
    "blocks",
    accessToken,
    isBlockOption,
    signal,
  );
}

export function listRequestFloors(
  accessToken: string,
  blockId: string,
  signal?: AbortSignal,
): Promise<RequestFloorOption[]> {
  return getOptions(
    "/api/v1/blocks/" + encodeURIComponent(blockId) + "/floors",
    "floors",
    accessToken,
    isFloorOption,
    signal,
  );
}

export function listRequestRooms(
  accessToken: string,
  floorId: string,
  signal?: AbortSignal,
): Promise<RequestRoomOption[]> {
  return getOptions(
    "/api/v1/floors/" + encodeURIComponent(floorId) + "/rooms",
    "rooms",
    accessToken,
    isRoomOption,
    signal,
  );
}
