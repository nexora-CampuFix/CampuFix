import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { getAdminDashboardOverview, type AdminDashboardOverview } from "./api/dashboardApi";
import { Button } from "../../components/ui/Button";
import { useLanguage, type TranslationKey } from "../../lib/LanguageContext";
import type { MaintenanceRequestStatus } from "../requests/types";

const statusLabelKeys: Record<MaintenanceRequestStatus, TranslationKey> = {
  SUBMITTED: "status.submitted",
  UNDER_REVIEW: "status.underReview",
  APPROVED: "status.approved",
  ASSIGNED: "status.assigned",
  IN_PROGRESS: "status.inProgress",
  RESOLVED: "status.resolved",
  REJECTED: "status.rejected",
  CANCELLED: "status.cancelled",
  CLOSED: "status.closed",
};

const statusOrder: readonly MaintenanceRequestStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "REJECTED",
  "CANCELLED",
 
];

function formatCount(value: number, language: "en" | "tr"): string {
  return new Intl.NumberFormat(language === "tr" ? "tr-TR" : "en-US").format(value);
}

export function AdminDashboardPage() {
  const { getAccessToken } = useAuth();
  const { language, t } = useLanguage();
  const [overview, setOverview] = useState<AdminDashboardOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;

    void getAccessToken()
      .then((accessToken) => getAdminDashboardOverview(accessToken))
      .then((result) => {
        if (active) {
          setOverview(result);
          setError("");
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setError(
            caughtError instanceof Error && caughtError.message
              ? caughtError.message
              : "The administrator dashboard failed. Please try again.",
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [getAccessToken, refreshKey]);

  function refresh() {
    setError("");
    setLoading(true);
    setRefreshKey((current) => current + 1);
  }

  return (
    <section className="admin-dashboard" aria-labelledby="admin-dashboard-title">
      <header className="admin-dashboard__heading">
        <div>
          <p className="requests-heading__eyebrow">CampuFix</p>
          <h1 id="admin-dashboard-title">{t("dashboard.overviewTitle")}</h1>
          <p className="admin-dashboard__subtitle">{t("dashboard.overviewSubtitle")}</p>
          <Link className="admin-dashboard__all-requests" to="/admin/requests">{t("adminQueue.viewAll")}</Link>
          <Link className="admin-dashboard__all-requests" to="/admin/users">{t("nav.adminUsers")}</Link>
          <Link className="admin-dashboard__all-requests" to="/admin/reports">{t("nav.adminReports")}</Link>
        </div>
        <Button
          variant="secondary"
          type="button"
          onClick={refresh}
          loading={loading}
          loadingLabel={t("dashboard.refreshing")}
        >
          {loading ? t("dashboard.refreshing") : t("dashboard.refresh")}
        </Button>
      </header>

      {loading ? (
        <p className="requests-state" role="status">{t("dashboard.loading")}</p>
      ) : error ? (
        <div className="requests-state requests-state--error" role="alert">
          <h2>{t("dashboard.errorTitle")}</h2>
          <p>{error || t("dashboard.error")}</p>
          <Button variant="secondary" type="button" onClick={refresh}>
            {t("dashboard.retry")}
          </Button>
        </div>
      ) : overview ? (
        <>
          <div className="admin-dashboard__total" aria-live="polite">
            <span>{t("dashboard.totalRequests")}</span>
            <strong>{formatCount(overview.total, language)}</strong>
          </div>
          {overview.total === 0 && (
            <div className="request-empty-state" role="status">
              <h2>{t("dashboard.emptyTitle")}</h2>
              <p>{t("dashboard.emptyText")}</p>
            </div>
          )}
          <div className="admin-dashboard__grid" role="list" aria-label={t("dashboard.overviewTitle")}>
            {statusOrder.map((status) => {
              const awaitingReview = status === "SUBMITTED" || status === "UNDER_REVIEW";
              return (
                <Link
                  className={`admin-dashboard__card admin-dashboard__card-link${awaitingReview ? " admin-dashboard__card--review" : ""}`}
                  key={status}
                  to={`/admin/requests?status=${status}`}
                  role="listitem"
                >
                  <span className="admin-dashboard__status">{t(statusLabelKeys[status])}</span>
                  {awaitingReview && (
                    <span className="admin-dashboard__review-label">{t("dashboard.awaitingReview")}</span>
                  )}
                  <strong>{formatCount(overview.counts[status], language)}</strong>
                </Link>
              );
            })}
          </div>
        </>
      ) : null}
    </section>
  );
}
