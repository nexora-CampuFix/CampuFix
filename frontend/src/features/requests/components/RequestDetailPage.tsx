import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import { getMaintenanceRequest } from "../api/requestsApi";
import { RequestStatusBadge } from "./RequestStatusBadge";
import type {
  MaintenanceRequest,
} from "../types";

function formatDateTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

export function RequestDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { getAccessToken } = useAuth();
  const [request, setRequest] = useState<MaintenanceRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    if (!requestId) {
      queueMicrotask(() => {
        setLoading(false);
        setError("The request link is invalid.");
      });
      return;
    }

    let active = true;

    void getAccessToken()
      .then((accessToken) => getMaintenanceRequest(accessToken, requestId))
      .then((result) => {
        if (active) {
          setRequest(result);
          setError("");
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setRequest(null);
          setError(
            caughtError instanceof Error
              ? caughtError.message
              : "We couldn't load this maintenance request.",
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
  }, [getAccessToken, requestId, retryKey]);

  return (
    <section className="request-detail-panel" aria-labelledby="request-detail-title">
      <Link className="request-detail-back" to="/requests">
        &larr; Back to My Requests
      </Link>

      {loading ? (
        <p className="requests-state" role="status">Loading request details...</p>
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
      ) : request ? (
        <>
          <div className="request-detail-heading">
            <div>
              <p className="requests-heading__eyebrow">{request.requestNumber}</p>
              <h1 id="request-detail-title">{request.title}</h1>
            </div>
            <RequestStatusBadge status={request.status} />
          </div>

          <dl className="request-detail-grid">
            <div>
              <dt>Description</dt>
              <dd>{request.description}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{request.category.name}</dd>
            </div>
            <div>
              <dt>Location</dt>
              <dd>
                {[
                  request.campus.name,
                  request.block?.name,
                  request.floor ? `Floor ${request.floor.name}` : null,
                  request.room ? `Room ${request.room.name}` : null,
                  request.additionalLocationDetails,
                ].filter((value): value is string => Boolean(value)).join(" / ") || "Not provided"}
              </dd>
            </div>
            <div>
              <dt>Submitted</dt>
              <dd>
                <time dateTime={request.createdAt}>
                  {formatDateTime(request.createdAt)}
                </time>
              </dd>
            </div>
          </dl>
        </>
      ) : null}
    </section>
  );
}
