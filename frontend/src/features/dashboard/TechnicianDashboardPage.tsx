import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { DataTable, type DataTableColumn } from "../../components/ui/DataTable";
import { StatusBadge } from "../../components/ui/StatusBadge";
import { useAuth } from "../auth/AuthContext";
import { listMaintenanceRequests, RequestApiError } from "../requests/api/requestsApi";
import { getEffectiveRequestPriority } from "../requests/status";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
  MaintenanceRequestStatus,
} from "../requests/types";
import { useLanguage, type TranslationKey } from "../../lib/LanguageContext";

const PAGE_SIZE = 25;
const requestStatuses: readonly MaintenanceRequestStatus[] = [
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "CLOSED",
  "REJECTED",
  "CANCELLED",
];
const statusTranslationKeys: Record<MaintenanceRequestStatus, TranslationKey> = {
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
const dateFormatters: Record<"en" | "tr", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }),
  tr: new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" }),
};

interface TechnicianRequestRow {
  request: MaintenanceRequest;
  location: string;
  createdAt: string;
}

function formatLocation(request: MaintenanceRequest): string {
  return [
    request.campus.name,
    request.block?.name,
    request.floor?.name,
    request.room?.name,
  ].filter((part): part is string => Boolean(part)).join(" / ");
}

function formatDate(value: string, language: "en" | "tr"): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatters[language].format(date);
}

export function TechnicianDashboardPage() {
  const { getAccessToken } = useAuth();
  const { language, t } = useLanguage();
  const [requests, setRequests] = useState<MaintenanceRequest[]>([]);
  const [meta, setMeta] = useState<MaintenanceRequestListMeta>({
    page: 1,
    limit: PAGE_SIZE,
    total: 0,
    totalPages: 1,
  });
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<MaintenanceRequestStatus | "">("");
  const [retryKey, setRetryKey] = useState(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState("");
  const [queryError, setQueryError] = useState<{ key: string; error: unknown } | null>(null);

  const queryKey = JSON.stringify({ page, status, retryKey });
  useEffect(() => {
    const controller = new AbortController();
    void getAccessToken()
      .then((accessToken) => listMaintenanceRequests(
        accessToken,
        {
          page,
          limit: PAGE_SIZE,
          status: status ? [status] : [],
        },
        controller.signal,
      ))
      .then((result) => {
        if (controller.signal.aborted) return;
        setRequests(result.requests);
        setMeta(result.meta);
        if (result.meta.totalPages > 0 && page > result.meta.totalPages) {
          setPage(result.meta.totalPages);
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError")) {
          setQueryError({ key: queryKey, error });
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadedQueryKey(queryKey);
      });
    return () => controller.abort();
  }, [getAccessToken, page, queryKey, status, retryKey]);

  const rows = useMemo<TechnicianRequestRow[]>(() => requests.map((request) => ({
    request,
    location: formatLocation(request),
    createdAt: formatDate(request.createdAt, language),
  })), [requests, language]);
  const columns = useMemo<DataTableColumn<TechnicianRequestRow>[]>(() => [
    {
      key: "request",
      header: t("requests.request"),
      className: "requests-row__request",
      render: ({ request }) => (
        <Link className="requests-row__link" to={`/technician/requests/${request.id}`}>
          <strong>{request.requestNumber}</strong>
          <span className="technician-dashboard__long-text">{request.title}</span>
        </Link>
      ),
    },
    { key: "category", header: t("requests.category"), render: ({ request }) => request.category.name },
    { key: "location", header: t("requests.location"), render: ({ location }) => location || t("requests.notProvided") },
    {
      key: "priority",
      header: t("requests.priority"),
      render: ({ request }) => {
        const priority = getEffectiveRequestPriority(request.priority);
        return <span className={`request-priority request-priority--${priority.toLowerCase()}`}>{t(`priority.${priority.toLowerCase()}` as "priority.low" | "priority.medium" | "priority.high")}</span>;
      },
    },
    { key: "status", header: t("requests.status"), render: ({ request }) => <StatusBadge status={request.status} /> },
    { key: "createdAt", header: t("requests.submitted"), render: ({ request, createdAt }) => <time dateTime={request.createdAt}>{createdAt}</time> },
  ], [t]);

  const isLoading = loadedQueryKey !== queryKey;
  const error = queryError?.key === queryKey ? queryError.error : null;
  const unauthorized = error instanceof RequestApiError && error.status === 401 ||
    error instanceof Error && /session.*expired|sign in again/i.test(error.message);
  const emptyMessage = status ? t("technicianQueue.noStatusMatches") : t("technicianQueue.empty");

  return (
    <section className="requests-panel technician-dashboard" aria-labelledby="technician-dashboard-title">
      <header className="requests-heading technician-dashboard__heading">
        <div>
          <p className="requests-heading__eyebrow">{t("technicianQueue.eyebrow")}</p>
          <h1 id="technician-dashboard-title">{t("technicianQueue.title")}</h1>
          <p className="technician-dashboard__subtitle">{t("technicianQueue.subtitle")}</p>
          <p className="requests-total" role="status">{t("technicianQueue.total", { count: meta.total })}</p>
        </div>
        <Button
          variant="secondary"
          className="technician-dashboard__refresh-button"
          type="button"
          loading={isLoading}
          loadingLabel={t("technicianQueue.refreshing")}
          onClick={() => setRetryKey((current) => current + 1)}
        >
          {isLoading ? t("technicianQueue.refreshing") : t("technicianQueue.refresh")}
        </Button>
      </header>

      <div className="technician-dashboard__filters">
        <div className="form-field">
          <label htmlFor="technician-request-status">{t("requests.status")}</label>
          <select
            id="technician-request-status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value as MaintenanceRequestStatus | "");
              setPage(1);
            }}
          >
            <option value="">{t("technicianQueue.allStatuses")}</option>
            {requestStatuses.map((requestStatus) => (
              <option value={requestStatus} key={requestStatus}>
                {t(statusTranslationKeys[requestStatus])}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? (
        <div className="requests-state requests-state--error" role="alert">
          <h2>{t("technicianQueue.errorTitle")}</h2>
          <p>{error instanceof Error ? error.message : t("technicianQueue.error")}</p>
          {unauthorized ? (
            <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link>
          ) : (
            <Button variant="secondary" type="button" onClick={() => setRetryKey((current) => current + 1)}>{t("technicianQueue.retry")}</Button>
          )}
        </div>
      ) : (
        <DataTable
          ariaLabel={t("technicianQueue.tableLabel")}
          columns={columns}
          rows={rows}
          getRowKey={({ request }) => request.id}
          emptyMessage={emptyMessage}
          loadingMessage={t("technicianQueue.loading")}
          loading={isLoading}
          actionsHeader={t("technicianQueue.action")}
          gridTemplateColumns="minmax(170px,1.3fr) minmax(110px,.8fr) minmax(160px,1.2fr) minmax(100px,.7fr) minmax(120px,.9fr) minmax(140px,1fr) minmax(105px,.7fr)"
          renderRowActions={({ request }) => (
            <Link className="ui-button ui-button--outline technician-dashboard__details" to={`/technician/requests/${request.id}`}>
              {t("technicianQueue.openDetails")}
            </Link>
          )}
        />
      )}

      {!error && meta.total > 0 && (
        <nav className="admin-queue__pagination" aria-label={t("technicianQueue.pagination")}>
          <Button variant="outline" type="button" disabled={isLoading || page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>{t("requests.previous")}</Button>
          <span>{t("adminQueue.pageSummary", { page: meta.page, pages: meta.totalPages, total: meta.total })}</span>
          <Button variant="outline" type="button" disabled={isLoading || page >= meta.totalPages} onClick={() => setPage((current) => current + 1)}>{t("requests.next")}</Button>
        </nav>
      )}
    </section>
  );
}
