import { memo, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { listMaintenanceRequests } from "../api/requestsApi";
import { RequestEmptyState } from "./RequestEmptyState";
import { RequestStatusBadge } from "./RequestStatusBadge";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
} from "../types";

const PAGE_SIZE = 25;
const requestDateTimeFormatter = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return requestDateTimeFormatter.format(date);
}

function locationSummary(request: MaintenanceRequest): string {
  const parts = [request.campus.name];
  if (request.block) parts.push(request.block.name);
  if (request.floor) parts.push(`Floor ${request.floor.name}`);
  if (request.room) parts.push(`Room ${request.room.name}`);
  if (request.additionalLocationDetails) {
    parts.push(request.additionalLocationDetails);
  }
  return parts.join(" / ");
}

const RequestListRow = memo(function RequestListRow({
  request,
}: {
  request: MaintenanceRequest;
}) {
  return (
    <article className="requests-row" role="row">
      <div role="cell" className="requests-row__request">
        <span className="requests-mobile-label">Request</span>
        <Link
          className="requests-row__link"
          to={`/requests/${request.id}`}
        >
          <strong>{request.requestNumber}</strong>
          <span>{request.title}</span>
        </Link>
      </div>
      <div role="cell">
        <span className="requests-mobile-label">Status</span>
        <RequestStatusBadge status={request.status} />
      </div>
      <div role="cell">
        <span className="requests-mobile-label">Category</span>
        {request.category.name}
      </div>
      <div role="cell">
        <span className="requests-mobile-label">Location</span>
        {locationSummary(request)}
      </div>
      <div role="cell">
        <span className="requests-mobile-label">Submitted</span>
        <time dateTime={request.createdAt}>{formatDateTime(request.createdAt)}</time>
      </div>
    </article>
  );
});

RequestListRow.displayName = "RequestListRow";

export function MyRequestsPage() {
  const { getAccessToken } = useAuth();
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

  useEffect(() => {
    let active = true;

    void getAccessToken()
      .then((accessToken) => listMaintenanceRequests(accessToken, page, PAGE_SIZE))
      .then((result) => {
        if (active) {
          setRequests(result.requests);
          setMeta(result.meta);
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "We couldn't load your maintenance requests.",
          );
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [getAccessToken, page, retryKey]);

  return (
    <section className="requests-panel" aria-labelledby="my-requests-title">
      <div className="requests-heading">
        <div>
          <p className="requests-heading__eyebrow">Maintenance requests</p>
          <h1 id="my-requests-title">My Requests</h1>
        </div>
        {meta.total > 0 && (
          <p className="requests-total" role="status">
            {meta.total} {meta.total === 1 ? "request" : "requests"}
          </p>
        )}
      </div>

      {loading ? (
        <p className="requests-state" role="status">Loading your requests...</p>
      ) : error ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>{error}</p>
          <button
            type="button"
            className="requests-secondary-button"
            onClick={() => {
              setLoading(true);
              setError("");
              setRetryKey((current) => current + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : requests.length === 0 && meta.total === 0 ? (
        <RequestEmptyState />
      ) : requests.length === 0 ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>The request service reported requests but returned none for this page.</p>
          <button
            type="button"
            className="requests-secondary-button"
            onClick={() => {
              setLoading(true);
              setError("");
              setRetryKey((current) => current + 1);
            }}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <div className="requests-table" role="table" aria-label="My maintenance requests">
            <div className="requests-table__header" role="row">
              <span role="columnheader">Request</span>
              <span role="columnheader">Status</span>
              <span role="columnheader">Category</span>
              <span role="columnheader">Location</span>
              <span role="columnheader">Submitted</span>
            </div>
            {requests.map((request) => (
              <RequestListRow key={request.id} request={request} />
            ))}
          </div>

          <nav className="requests-pagination" aria-label="Request list pagination">
            <button
              type="button"
              className="requests-secondary-button"
              disabled={meta.page <= 1}
              onClick={() => {
                setLoading(true);
                setError("");
                setPage((current) => Math.max(1, current - 1));
              }}
            >
              Previous
            </button>
            <span aria-current="page">
              Page {meta.page} of {meta.totalPages}
            </span>
            <button
              type="button"
              className="requests-secondary-button"
              disabled={meta.page >= meta.totalPages}
              onClick={() => {
                setLoading(true);
                setError("");
                setPage((current) => current + 1);
              }}
            >
              Next
            </button>
          </nav>
        </>
      )}
    </section>
  );
}
