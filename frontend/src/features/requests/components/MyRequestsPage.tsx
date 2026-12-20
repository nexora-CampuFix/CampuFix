import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { listMaintenanceRequests } from "../api/requestsApi";
import { RequestEmptyState } from "./RequestEmptyState";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { DataTable, type DataTableColumn } from "../../../components/ui/DataTable";
import { Button } from "../../../components/ui/Button";
import { useLanguage, type TranslationKey } from "../../../lib/LanguageContext";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
} from "../types";

const PAGE_SIZE = 25;
const REQUEST_TABLE_COLUMNS =
  "minmax(180px, 1.4fr) minmax(110px, 0.8fr) minmax(120px, 0.9fr) minmax(180px, 1.4fr) minmax(150px, 0.9fr)";

const dateTimeFormatters: Record<"en" | "tr", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  }),
  tr: new Intl.DateTimeFormat("tr-TR", {
    dateStyle: "medium",
    timeStyle: "short",
  }),
};

interface RequestTableRow {
  request: MaintenanceRequest;
  locationText: string;
  formattedCreatedAt: string;
}

function getRequestRowKey(row: RequestTableRow): string {
  return row.request.id;
}

function formatDateTime(value: string, language: "en" | "tr"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return dateTimeFormatters[language].format(date);
}

function formatLocation(
  request: MaintenanceRequest,
  t: (key: TranslationKey, values?: Readonly<Record<string, string | number>>) => string,
): string {
  const parts = [request.campus.name];
  if (request.block) parts.push(request.block.name);
  if (request.floor) parts.push(t("requests.floor", { name: request.floor.name }));
  if (request.room) parts.push(t("requests.room", { name: request.room.name }));
  if (request.additionalLocationDetails) parts.push(request.additionalLocationDetails);
  return parts.join(" / ");
}

export function MyRequestsPage() {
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  const tableRows = useMemo<RequestTableRow[]>(
    () =>
      requests.map((request) => ({
        request,
        locationText: formatLocation(request, t),
        formattedCreatedAt: formatDateTime(request.createdAt, language),
      })),
    [requests, language, t],
  );

  const columns = useMemo<DataTableColumn<RequestTableRow>[]>(
    () => [
      {
        key: "request",
        header: t("requests.request"),
        className: "requests-row__request",
        render: ({ request }) => (
          <Link className="requests-row__link" to={`/requests/${request.id}`}>
            <strong>{request.requestNumber}</strong>
            <span>{request.title}</span>
          </Link>
        ),
      },
      {
        key: "status",
        header: t("requests.status"),
        render: ({ request }) => <StatusBadge status={request.status} />,
      },
      {
        key: "category",
        header: t("requests.category"),
        render: ({ request }) => request.category.name,
      },
      {
        key: "location",
        header: t("requests.location"),
        render: ({ locationText }) => locationText,
      },
      {
        key: "submitted",
        header: t("requests.submitted"),
        render: ({ request, formattedCreatedAt }) => (
          <time dateTime={request.createdAt}>{formattedCreatedAt}</time>
        ),
      },
    ],
    [t],
  );

  useEffect(() => {
    const controller = new AbortController();

    void getAccessToken()
      .then((accessToken) => {
        if (controller.signal.aborted) {
          return null;
        }
        return listMaintenanceRequests(
          accessToken,
          page,
          PAGE_SIZE,
          controller.signal,
        );
      })
      .then((result) => {
        if (result && !controller.signal.aborted) {
          setRequests(result.requests);
          setMeta(result.meta);
        }
      })
      .catch((caughtError: unknown) => {
        if (
          controller.signal.aborted ||
          (caughtError instanceof DOMException && caughtError.name === "AbortError")
        ) {
          return;
        }
        setError(
          caughtError instanceof Error
            ? caughtError.message
            : "",
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [getAccessToken, page, retryKey]);

  const handleRetry = useCallback(() => {
    setLoading(true);
    setError("");
    setRetryKey((current) => current + 1);
  }, []);

  const handlePreviousPage = useCallback(() => {
    setLoading(true);
    setError("");
    setPage((current) => Math.max(1, current - 1));
  }, []);

  const handleNextPage = useCallback(() => {
    setLoading(true);
    setError("");
    setPage((current) => current + 1);
  }, []);

  return (
    <section className="requests-panel" aria-labelledby="my-requests-title">
      <div className="requests-heading">
        <div>
          <p className="requests-heading__eyebrow">{t("requests.eyebrow")}</p>
          <h1 id="my-requests-title">{t("requests.title")}</h1>
        </div>
        <div className="requests-heading__actions">
          <Link className="ui-button sign-in-button ui-button--medium requests-new-link" to="/requests/new">
            {t("submission.submit")}
          </Link>
          {meta.total > 0 && (
            <p className="requests-total" role="status">
              {meta.total === 1
                ? t("requests.one", { count: meta.total })
                : t("requests.many", { count: meta.total })}
            </p>
          )}
        </div>
      </div>

      {loading ? (
        <p className="requests-state" role="status">{t("requests.loading")}</p>
      ) : error ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>{error || t("requests.loadError")}</p>
          <Button
            variant="secondary"
            type="button"
            onClick={handleRetry}
          >
            {t("requests.tryAgain")}
          </Button>
        </div>
      ) : requests.length === 0 && meta.total === 0 ? (
        <RequestEmptyState />
      ) : requests.length === 0 ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>{t("requests.inconsistent")}</p>
          <Button
            variant="secondary"
            type="button"
            onClick={handleRetry}
          >
            {t("requests.tryAgain")}
          </Button>
        </div>
      ) : (
        <>
          <DataTable
            ariaLabel={t("requests.tableLabel")}
            columns={columns}
            rows={tableRows}
            getRowKey={getRequestRowKey}
            emptyMessage={t("requests.emptyText")}
            loadingMessage={t("requests.loading")}
            gridTemplateColumns={REQUEST_TABLE_COLUMNS}
          />

          <nav className="requests-pagination" aria-label={t("requests.pagination")}>
            <Button
              variant="secondary"
              className="my-requests-pagination__button"
              type="button"
              disabled={meta.page <= 1}
              onClick={handlePreviousPage}
            >
              {t("requests.previous")}
            </Button>
            <span aria-current="page">
              {t("requests.page", { page: meta.page, total: meta.totalPages })}
            </span>
            <Button
              variant="secondary"
              className="my-requests-pagination__button"
              type="button"
              disabled={meta.page >= meta.totalPages}
              onClick={handleNextPage}
            >
              {t("requests.next")}
            </Button>
          </nav>
        </>
      )}
    </section>
  );
}
