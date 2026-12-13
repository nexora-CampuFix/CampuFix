import { memo } from "react";
import type { MaintenanceRequestStatus } from "../types";
import { StatusBadge } from "../../../components/ui/StatusBadge";

export const RequestStatusBadge = memo(function RequestStatusBadge({
  status,
}: {
  status: MaintenanceRequestStatus;
}) {
  return <StatusBadge status={status} />;
});
