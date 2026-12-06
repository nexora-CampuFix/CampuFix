import type { MaintenanceRequestStatus } from "../types";
import { REQUEST_STATUS_LABELS } from "../status";

export function RequestStatusBadge({
  status,
}: {
  status: MaintenanceRequestStatus;
}) {
  return (
    <span
      className={`request-status request-status--${status.toLowerCase()}`}
      aria-label={`Request status: ${REQUEST_STATUS_LABELS[status]}`}
    >
      <span className="request-status__dot" aria-hidden="true" />
      {REQUEST_STATUS_LABELS[status]}
    </span>
  );
}
