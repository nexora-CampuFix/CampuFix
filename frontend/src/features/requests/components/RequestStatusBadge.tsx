import type { MaintenanceRequestStatus } from "../types";
import { StatusBadge } from "../../../components/ui/StatusBadge";

export function RequestStatusBadge({
  status,
}: {
  status: MaintenanceRequestStatus;
}) {
  return <StatusBadge status={status} />;
}
