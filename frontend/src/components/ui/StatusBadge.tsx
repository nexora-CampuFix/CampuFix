import { memo } from "react";
import { useLanguage, type TranslationKey } from "../../lib/LanguageContext";
import type { MaintenanceRequestStatus } from "../../features/requests/types";

const statusTranslationKeys: Partial<Record<MaintenanceRequestStatus, TranslationKey>> = {
  SUBMITTED: "status.submitted",
  UNDER_REVIEW: "status.underReview",
  APPROVED: "status.approved",
  ASSIGNED: "status.assigned",
  IN_PROGRESS: "status.inProgress",
  RESOLVED: "status.resolved",
  CLOSED: "status.closed",
  REJECTED: "status.rejected",
  CANCELLED: "status.cancelled",
};

export interface StatusBadgeProps {
  status: string;
  label?: string;
  className?: string;
}

export const StatusBadge = memo(function StatusBadge({
  status,
  label,
  className = "",
}: StatusBadgeProps) {
  const { t } = useLanguage();
  const normalizedStatus = status.trim().toUpperCase();
  const translationKey = statusTranslationKeys[normalizedStatus as MaintenanceRequestStatus];
  const displayLabel = label ?? (translationKey ? t(translationKey) : t("status.unknown"));
  const statusClass = translationKey ? normalizedStatus.toLowerCase() : "unknown";

  return (
    <span
      className={`request-status request-status--${statusClass} ${className}`.trim()}
      aria-label={t("status.requestStatus", { status: displayLabel })}
    >
      <span className="request-status__dot" aria-hidden="true" />
      {displayLabel}
    </span>
  );
});
