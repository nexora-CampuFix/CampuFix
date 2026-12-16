import type { UserProfile } from "../profile/types";
import type {
  MaintenanceRequest,
  MaintenanceRequestPriority,
  MaintenanceRequestStatus,
} from "./types";

export const REQUEST_STATUS_LABELS: Record<MaintenanceRequestStatus, string> = {
  SUBMITTED: "Submitted",
  UNDER_REVIEW: "Under review",
  APPROVED: "Approved",
  ASSIGNED: "Assigned",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
};

export const CANCELLABLE_REQUEST_STATUSES: readonly MaintenanceRequestStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
];

export function getEffectiveRequestPriority(
  priority: MaintenanceRequestPriority | null | undefined,
): MaintenanceRequestPriority {
  return priority ?? "MEDIUM";
}

/**
 * Mirrors backend eligibility for showing the Cancel Request action;
 * the backend remains the final authorization and transition authority.
 */
export function canCancelMaintenanceRequest(
  request: Pick<MaintenanceRequest, "status" | "requesterId">,
  profile: Pick<UserProfile, "id" | "role"> | null,
): boolean {
  if (!profile) {
    return false;
  }
  if (profile.role !== "STUDENT" && profile.role !== "STAFF") {
    return false;
  }
  if (!request.requesterId || request.requesterId !== profile.id) {
    return false;
  }
  return CANCELLABLE_REQUEST_STATUSES.includes(request.status);
}
