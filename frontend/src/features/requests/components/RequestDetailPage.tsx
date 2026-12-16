import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import {
  cancelMaintenanceRequest,
  fetchRequestAttachmentBlob,
  getMaintenanceRequest,
  getRequestAssignmentHistory,
  getRequestStatusHistory,
  isSupportedAttachmentMimeType,
  MAX_CANCELLATION_NOTE_LENGTH,
  RequestApiError,
} from "../api/requestsApi";
import {
  canCancelMaintenanceRequest,
  getEffectiveRequestPriority,
} from "../status";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { TextInput } from "../../../components/ui/TextInput";
import type {
  AssignmentHistory,
  AttachmentSummary,
  MaintenanceRequest,
  MaintenanceRequestPriority,
  StatusHistory,
} from "../types";
import { useLanguage, type TranslationKey } from "../../../lib/LanguageContext";

const priorityTranslationKeys: Record<MaintenanceRequestPriority, TranslationKey> = {
  LOW: "priority.low",
  MEDIUM: "priority.medium",
  HIGH: "priority.high",
};

type AttachmentItemState =
  | { status: "loading" }
  | { status: "ready"; objectUrl: string }
  | { status: "error"; reason: "unsupported" | "failed"; message?: string };

function buildInitialAttachmentStates(
  attachments: readonly AttachmentSummary[],
): Record<string, AttachmentItemState> {
  const states: Record<string, AttachmentItemState> = {};
  for (const attachment of attachments) {
    states[attachment.id] = isSupportedAttachmentMimeType(attachment.mimeType)
      ? { status: "loading" }
      : { status: "error", reason: "unsupported" };
  }
  return states;
}

function formatFileSize(sizeBytes: number): string {
  if (sizeBytes < 1024) {
    return `${sizeBytes} B`;
  }
  if (sizeBytes < 1024 * 1024) {
    return `${(sizeBytes / 1024).toFixed(1)} KB`;
  }
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

function haveSameAttachments(
  previous: readonly AttachmentSummary[],
  next: readonly AttachmentSummary[],
): boolean {
  return (
    previous.length === next.length &&
    previous.every(
      (item, index) =>
        item.id === next[index]?.id && item.url === next[index]?.url,
    )
  );
}

function formatDateTime(value: string, language: "en" | "tr"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return new Intl.DateTimeFormat(language === "tr" ? "tr-TR" : "en-US", {
    dateStyle: "long",
    timeStyle: "short",
  }).format(date);
}

function RequestAttachmentsSection({
  requestId,
  attachments,
  language,
}: {
  requestId: string;
  attachments: readonly AttachmentSummary[];
  language: "en" | "tr";
}) {
  const { getAccessToken } = useAuth();
  const { t } = useLanguage();
  const [attachmentStates, setAttachmentStates] = useState<
    Record<string, AttachmentItemState>
  >(() => buildInitialAttachmentStates(attachments));
  const [previewAttachmentId, setPreviewAttachmentId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    const controller = new AbortController();
    const createdUrls: string[] = [];

    if (attachments.length === 0) {
      return () => {
        controller.abort();
      };
    }

    const supportedAttachments = attachments.filter((attachment) =>
      isSupportedAttachmentMimeType(attachment.mimeType),
    );

    if (supportedAttachments.length === 0) {
      return () => {
        controller.abort();
      };
    }

    void getAccessToken()
      .then(async (accessToken) => {
        if (controller.signal.aborted) {
          return;
        }
        await Promise.all(
          supportedAttachments.map(async (attachment) => {
            try {
              const blob = await fetchRequestAttachmentBlob(
                accessToken,
                requestId,
                attachment,
                controller.signal,
              );
              if (controller.signal.aborted) {
                return;
              }
              const objectUrl = URL.createObjectURL(blob);
              if (controller.signal.aborted) {
                URL.revokeObjectURL(objectUrl);
                return;
              }
              createdUrls.push(objectUrl);
              setAttachmentStates((current) => ({
                ...current,
                [attachment.id]: { status: "ready", objectUrl },
              }));
            } catch (caughtError: unknown) {
              if (
                controller.signal.aborted ||
                (caughtError instanceof DOMException &&
                  caughtError.name === "AbortError")
              ) {
                return;
              }
              setAttachmentStates((current) => ({
                ...current,
                [attachment.id]: {
                  status: "error",
                  reason: "failed",
                  message:
                    caughtError instanceof Error
                      ? caughtError.message
                      : undefined,
                },
              }));
            }
          }),
        );
      })
      .catch((caughtError: unknown) => {
        if (
          controller.signal.aborted ||
          (caughtError instanceof DOMException &&
            caughtError.name === "AbortError")
        ) {
          return;
        }
        const message =
          caughtError instanceof Error ? caughtError.message : undefined;
        setAttachmentStates((current) => {
          const next = { ...current };
          for (const attachment of supportedAttachments) {
            if (next[attachment.id]?.status === "loading") {
              next[attachment.id] = {
                status: "error",
                reason: "failed",
                message,
              };
            }
          }
          return next;
        });
      });

    return () => {
      controller.abort();
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, [attachments, getAccessToken, requestId]);

  const previewAttachment = previewAttachmentId
    ? attachments.find((item) => item.id === previewAttachmentId) ?? null
    : null;
  const previewState = previewAttachment
    ? attachmentStates[previewAttachment.id]
    : undefined;
  const previewOpen = Boolean(
    previewAttachment && previewState?.status === "ready",
  );

  return (
    <section
      className="request-attachments-section"
      aria-labelledby="request-attachments-title"
    >
      <h2 id="request-attachments-title">{t("attachments.title")}</h2>
      {attachments.length === 0 ? (
        <p className="request-attachments-empty">{t("attachments.empty")}</p>
      ) : (
        <ul className="request-attachments-grid">
          {attachments.map((attachment) => {
            const state = attachmentStates[attachment.id] ?? {
              status: "loading" as const,
            };

            return (
              <li className="request-attachment-card" key={attachment.id}>
                {state.status === "ready" ? (
                  <button
                    type="button"
                    className="request-attachment-thumb-button"
                    aria-label={t("attachments.previewButton", {
                      name: attachment.originalName,
                    })}
                    onClick={() => setPreviewAttachmentId(attachment.id)}
                  >
                    <img
                      className="request-attachment-thumb"
                      src={state.objectUrl}
                      alt={t("attachments.imageAlt", {
                        name: attachment.originalName,
                      })}
                    />
                  </button>
                ) : state.status === "error" ? (
                  <div
                    className="request-attachment-placeholder request-attachment-placeholder--error"
                    role="alert"
                  >
                    <span>
                      {state.reason === "unsupported"
                        ? t("attachments.unsupported")
                        : state.message || t("attachments.loadItemError")}
                    </span>
                  </div>
                ) : (
                  <div
                    className="request-attachment-placeholder"
                    role="status"
                  >
                    <span>{t("attachments.loadingItem")}</span>
                  </div>
                )}
                <div className="request-attachment-meta">
                  <span className="request-attachment-name">
                    {attachment.originalName}
                  </span>
                  <span className="request-attachment-size">
                    {formatFileSize(attachment.sizeBytes)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={previewOpen}
        title={previewAttachment?.originalName ?? t("attachments.title")}
        closeLabel={t("dialog.close")}
        className="request-attachment-preview-dialog"
        onOpenChange={(open) => {
          if (!open) {
            setPreviewAttachmentId(null);
          }
        }}
        actions={(
          <Button
            variant="secondary"
            type="button"
            onClick={() => setPreviewAttachmentId(null)}
          >
            {t("attachments.closePreview")}
          </Button>
        )}
      >
        {previewAttachment && previewState?.status === "ready" && (
          <figure className="request-attachment-preview">
            <img
              className="request-attachment-preview__image"
              src={previewState.objectUrl}
              alt={t("attachments.imageAlt", {
                name: previewAttachment.originalName,
              })}
            />
            <figcaption className="request-attachment-preview__meta">
              {formatFileSize(previewAttachment.sizeBytes)} ·{" "}
              <time dateTime={previewAttachment.createdAt}>
                {formatDateTime(previewAttachment.createdAt, language)}
              </time>
            </figcaption>
          </figure>
        )}
      </Dialog>
    </section>
  );
}

type RequestTimelineEvent =
  | {
      kind: "status";
      key: string;
      timestampMs: number;
      sequence: number;
      entry: StatusHistory;
    }
  | {
      kind: "assignment";
      key: string;
      timestampMs: number;
      sequence: number;
      entry: AssignmentHistory;
    };

function parseTimestampMs(value: string): number {
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatAssignmentSummary(
  entry: AssignmentHistory,
  t: (key: TranslationKey, values?: Readonly<Record<string, string | number>>) => string,
): string {
  const previousName = entry.previousTechnician?.displayName;
  const nextName = entry.newTechnician?.displayName;

  if (previousName && nextName) {
    return t("history.reassignedFromTo", {
      previous: previousName,
      next: nextName,
    });
  }
  if (!previousName && nextName) {
    return t("history.assignedTo", { name: nextName });
  }
  if (previousName && !nextName) {
    return t("history.unassigned", { previous: previousName });
  }
  return t("history.assignmentUpdated");
}

function RequestHistorySection({
  requestId,
  language,
}: {
  requestId: string;
  language: "en" | "tr";
}) {
  const { getAccessToken } = useAuth();
  const { t } = useLanguage();
  const [statusHistory, setStatusHistory] = useState<StatusHistory[]>([]);
  const [assignmentHistory, setAssignmentHistory] = useState<AssignmentHistory[]>(
    [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [hasError, setHasError] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    void getAccessToken()
      .then(async (accessToken) => {
        if (controller.signal.aborted) {
          return null;
        }
        const [nextStatusHistory, nextAssignmentHistory] = await Promise.all([
          getRequestStatusHistory(accessToken, requestId, controller.signal),
          getRequestAssignmentHistory(accessToken, requestId, controller.signal),
        ]);
        return { nextStatusHistory, nextAssignmentHistory };
      })
      .then((result) => {
        if (result && !controller.signal.aborted) {
          setStatusHistory(result.nextStatusHistory);
          setAssignmentHistory(result.nextAssignmentHistory);
          setError("");
          setHasError(false);
        }
      })
      .catch((caughtError: unknown) => {
        if (
          controller.signal.aborted ||
          (caughtError instanceof DOMException &&
            caughtError.name === "AbortError")
        ) {
          return;
        }
        setStatusHistory([]);
        setAssignmentHistory([]);
        setError(caughtError instanceof Error ? caughtError.message : "");
        setHasError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [getAccessToken, requestId, retryKey]);

  const timelineEvents = useMemo<RequestTimelineEvent[]>(() => {
    const events: RequestTimelineEvent[] = [];

    statusHistory.forEach((entry, index) => {
      events.push({
        kind: "status",
        key: `status-${entry.id}`,
        timestampMs: parseTimestampMs(entry.createdAt),
        sequence: index,
        entry,
      });
    });

    assignmentHistory.forEach((entry, index) => {
      events.push({
        kind: "assignment",
        key: `assignment-${entry.id}`,
        timestampMs: parseTimestampMs(entry.createdAt),
        sequence: statusHistory.length + index,
        entry,
      });
    });

    events.sort(
      (a, b) => a.timestampMs - b.timestampMs || a.sequence - b.sequence,
    );
    return events;
  }, [assignmentHistory, statusHistory]);

  return (
    <section
      className="request-history-section"
      aria-labelledby="request-history-title"
    >
      <h2 id="request-history-title">{t("history.title")}</h2>
      {loading ? (
        <p className="requests-state" role="status">
          {t("history.loading")}
        </p>
      ) : hasError ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>{error || t("history.error")}</p>
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setLoading(true);
              setError("");
              setHasError(false);
              setRetryKey((current) => current + 1);
            }}
          >
            {t("history.retry")}
          </Button>
        </div>
      ) : timelineEvents.length === 0 ? (
        <p className="request-history-empty" role="status">
          {t("history.empty")}
        </p>
      ) : (
        <ol className="request-history-timeline">
          {timelineEvents.map((event) => (
            <li className="request-history-item" key={event.key}>
              <div className="request-history-item__header">
                <span className="request-history-item__type">
                  {event.kind === "status"
                    ? t("history.statusEvent")
                    : t("history.assignmentEvent")}
                </span>
                <time
                  className="request-history-item__time"
                  dateTime={event.entry.createdAt}
                >
                  {formatDateTime(event.entry.createdAt, language)}
                </time>
              </div>
              {event.kind === "status" ? (
                <>
                  <div className="request-history-transition">
                    {event.entry.previousStatus !== null ? (
                      <StatusBadge status={event.entry.previousStatus} />
                    ) : (
                      <span className="request-history-initial">
                        {t("history.initialStatus")}
                      </span>
                    )}
                    <span className="request-history-arrow" aria-hidden="true">
                      →
                    </span>
                    <StatusBadge status={event.entry.newStatus} />
                  </div>
                  {event.entry.note?.trim() && (
                    <p className="request-history-note">
                      <strong>{t("history.note")}:</strong> {event.entry.note}
                    </p>
                  )}
                </>
              ) : (
                <p className="request-history-assignment">
                  {formatAssignmentSummary(event.entry, t)}
                </p>
              )}
              {event.entry.actor?.displayName && (
                <p className="request-history-actor">
                  {t("history.actor", { name: event.entry.actor.displayName })}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isValidUuid(value: string | undefined): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value.trim());
}

type RequestDetailErrorState =
  | { kind: "not-found" }
  | { kind: "unauthorized" }
  | { kind: "forbidden" }
  | { kind: "network" }
  | { kind: "server"; message: string };

function classifyRequestDetailError(error: unknown): RequestDetailErrorState {
  if (error instanceof RequestApiError) {
    if (error.status === 404 || error.code === "REQUEST_NOT_FOUND") {
      return { kind: "not-found" };
    }
    if (error.status === 401 || error.code === "UNAUTHORIZED") {
      return { kind: "unauthorized" };
    }
    if (
      error.status === 403 ||
      error.code === "FORBIDDEN" ||
      error.code === "ACCOUNT_SUSPENDED"
    ) {
      return { kind: "forbidden" };
    }
    return { kind: "server", message: error.message };
  }
  if (error instanceof TypeError) {
    return { kind: "network" };
  }
  return {
    kind: "server",
    message: error instanceof Error ? error.message : "",
  };
}

function RequestDetailLoadingSkeleton() {
  const { t } = useLanguage();

  return (
    <div
      className="request-detail-skeleton"
      role="status"
      aria-live="polite"
      aria-busy="true"
    >
      <p className="request-detail-skeleton__status">
        {t("requests.detailLoading")}
      </p>
      <div className="request-detail-skeleton__header" aria-hidden="true">
        <div className="request-detail-skeleton__bar request-detail-skeleton__bar--eyebrow" />
        <div className="request-detail-skeleton__bar request-detail-skeleton__bar--title" />
      </div>
      <div className="request-detail-skeleton__grid" aria-hidden="true">
        <div className="request-detail-skeleton__card request-detail-skeleton__card--full" />
        <div className="request-detail-skeleton__card" />
        <div className="request-detail-skeleton__card" />
        <div className="request-detail-skeleton__card" />
        <div className="request-detail-skeleton__card" />
      </div>
    </div>
  );
}

function RequestDetailFeedbackPanel({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action: React.ReactNode;
}) {
  return (
    <div
      className="requests-state requests-state--error request-detail-feedback"
      role="alert"
    >
      <h1 id="request-detail-feedback-title">{title}</h1>
      <p>{message}</p>
      <div className="request-detail-feedback__actions">{action}</div>
    </div>
  );
}

function RequestDetailView({ requestId }: { requestId: string }) {
  const { getAccessToken, profile } = useAuth();
  const { language, t } = useLanguage();
  const [request, setRequest] = useState<MaintenanceRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<RequestDetailErrorState | null>(
    null,
  );
  const [retryKey, setRetryKey] = useState(0);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelNote, setCancelNote] = useState("");
  const [cancelNoteError, setCancelNoteError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelSuccess, setCancelSuccess] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const activeRequestSeqRef = useRef(0);
  const cancellationLock = useRef(false);
  const successNoticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const requestSeq = ++activeRequestSeqRef.current;
    const isCurrent = () =>
      !controller.signal.aborted && requestSeq === activeRequestSeqRef.current;

    void getAccessToken()
      .then((accessToken) => {
        if (!isCurrent()) {
          return null;
        }
        return getMaintenanceRequest(
          accessToken,
          requestId,
          controller.signal,
        );
      })
      .then((result) => {
        if (result && isCurrent()) {
          setRequest(result);
          setErrorState(null);
          setCancelSuccess("");
          setCancelError("");
          setCancelNoteError("");
          setCancelDialogOpen(false);
        }
      })
      .catch((caughtError: unknown) => {
        if (
          !isCurrent() ||
          (caughtError instanceof DOMException && caughtError.name === "AbortError")
        ) {
          return;
        }
        setRequest(null);
        setErrorState(classifyRequestDetailError(caughtError));
      })
      .finally(() => {
        if (isCurrent()) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [getAccessToken, requestId, retryKey]);

  function handleRetry() {
    setLoading(true);
    setErrorState(null);
    setRetryKey((current) => current + 1);
  }

  function openCancelDialog() {
    setCancelNote("");
    setCancelNoteError("");
    setCancelError("");
    setCancelDialogOpen(true);
  }

  function handleDialogOpenChange(nextOpen: boolean) {
    if (isCancelling) {
      return;
    }
    setCancelDialogOpen(nextOpen);
    if (!nextOpen) {
      setCancelError("");
      setCancelNoteError("");
    }
  }

  async function handleConfirmCancel() {
    if (!request || cancellationLock.current || isCancelling) {
      return;
    }

    const trimmedNote = cancelNote.trim();
    if (trimmedNote.length > MAX_CANCELLATION_NOTE_LENGTH) {
      setCancelNoteError(t("cancel.noteTooLong"));
      return;
    }

    setCancelNoteError("");
    setCancelError("");
    cancellationLock.current = true;
    setIsCancelling(true);

    try {
      const accessToken = await getAccessToken();
      const updatedRequest = await cancelMaintenanceRequest(
        accessToken,
        request.id,
        trimmedNote || null,
      );
      setRequest((current) =>
        current && haveSameAttachments(current.attachments, updatedRequest.attachments)
          ? { ...updatedRequest, attachments: current.attachments }
          : updatedRequest,
      );
      setCancelSuccess(t("cancel.success"));
      setCancelDialogOpen(false);
      setCancelNote("");
      requestAnimationFrame(() => {
        successNoticeRef.current?.focus();
      });
    } catch (caughtError: unknown) {
      setCancelError(
        caughtError instanceof Error && caughtError.message
          ? caughtError.message
          : t("cancel.errorFallback"),
      );
    } finally {
      cancellationLock.current = false;
      setIsCancelling(false);
    }
  }

  const canCancel = request ? canCancelMaintenanceRequest(request, profile) : false;
  const effectivePriority = request
    ? getEffectiveRequestPriority(request.priority)
    : "MEDIUM";
  const priorityLabel = t(priorityTranslationKeys[effectivePriority]);

  return (
    <section
      className="request-detail-panel"
      aria-labelledby={
        errorState ? "request-detail-feedback-title" : "request-detail-title"
      }
    >
      <Link className="request-detail-back" to="/requests">
        {t("requests.back")}
      </Link>

      {loading ? (
        <RequestDetailLoadingSkeleton />
      ) : errorState ? (
        errorState.kind === "not-found" ? (
          <RequestDetailFeedbackPanel
            title={t("requests.notFoundTitle")}
            message={t("requests.notFoundMessage")}
            action={(
              <Link className="ui-button ui-button--outline request-detail-feedback__link" to="/requests">
                {t("requests.backToList")}
              </Link>
            )}
          />
        ) : errorState.kind === "unauthorized" ? (
          <RequestDetailFeedbackPanel
            title={t("requests.forbiddenTitle")}
            message={t("requests.unauthorizedMessage")}
            action={(
              <Link className="ui-button ui-button--outline request-detail-feedback__link" to="/login">
                {t("route.returnToSignIn")}
              </Link>
            )}
          />
        ) : errorState.kind === "forbidden" ? (
          <RequestDetailFeedbackPanel
            title={t("requests.forbiddenTitle")}
            message={t("requests.forbiddenMessage")}
            action={(
              <Link className="ui-button ui-button--outline request-detail-feedback__link" to="/requests">
                {t("requests.backToList")}
              </Link>
            )}
          />
        ) : (
          <RequestDetailFeedbackPanel
            title={t("requests.loadFailedTitle")}
            message={
              errorState.kind === "network"
                ? t("requests.networkError")
                : errorState.message || t("requests.detailError")
            }
            action={(
              <Button variant="secondary" type="button" onClick={handleRetry}>
                {t("requests.tryAgainDetail")}
              </Button>
            )}
          />
        )
      ) : request ? (
        <>
          <div className="request-detail-heading">
            <div>
              <p className="requests-heading__eyebrow">{request.requestNumber}</p>
              <h1 id="request-detail-title">{request.title}</h1>
            </div>
            <StatusBadge status={request.status} />
          </div>

          <dl className="request-detail-grid">
            <div className="request-detail-grid__full">
              <dt>{t("requests.description")}</dt>
              <dd className="request-detail-description">{request.description}</dd>
            </div>
            <div>
              <dt>{t("requests.category")}</dt>
              <dd>{request.category.name}</dd>
            </div>
            <div>
              <dt>{t("requests.priority")}</dt>
              <dd>
                <span
                  className={`request-priority request-priority--${effectivePriority.toLowerCase()}`}
                  aria-label={t("requests.priorityLabel", {
                    priority: priorityLabel,
                  })}
                >
                  <span className="request-status__dot" aria-hidden="true" />
                  {priorityLabel}
                </span>
              </dd>
            </div>
            <div>
              <dt>{t("requests.campus")}</dt>
              <dd>{request.campus.name}</dd>
            </div>
            {request.block?.name && (
              <div>
                <dt>{t("requests.building")}</dt>
                <dd>{request.block.name}</dd>
              </div>
            )}
            {request.floor?.name && (
              <div>
                <dt>{t("requests.floorLabel")}</dt>
                <dd>{request.floor.name}</dd>
              </div>
            )}
            {request.room?.name && (
              <div>
                <dt>{t("requests.roomLabel")}</dt>
                <dd>{request.room.name}</dd>
              </div>
            )}
            {request.additionalLocationDetails?.trim() && (
              <div className="request-detail-grid__full">
                <dt>{t("requests.additionalLocation")}</dt>
                <dd className="request-detail-description">
                  {request.additionalLocationDetails}
                </dd>
              </div>
            )}
            <div>
              <dt>{t("requests.submitted")}</dt>
              <dd>
                <time dateTime={request.createdAt}>
                  {formatDateTime(request.createdAt, language)}
                </time>
              </dd>
            </div>
          </dl>

          <RequestAttachmentsSection
            key={request.id}
            requestId={request.id}
            attachments={request.attachments}
            language={language}
          />

          <RequestHistorySection
            key={`${request.id}:${request.status}`}
            requestId={request.id}
            language={language}
          />

          {cancelSuccess && (
            <p
              ref={successNoticeRef}
              className="request-detail-notice"
              role="status"
              tabIndex={-1}
            >
              {cancelSuccess}
            </p>
          )}

          {canCancel && (
            <div className="request-detail-actions">
              <Button variant="danger" type="button" onClick={openCancelDialog}>
                {t("requests.cancelButton")}
              </Button>
            </div>
          )}

          <Dialog
            open={cancelDialogOpen}
            title={t("cancel.dialogTitle")}
            closeLabel={t("dialog.close")}
            onOpenChange={handleDialogOpenChange}
            dismissible={!isCancelling}
            actions={(
              <>
                <Button
                  variant="outline"
                  type="button"
                  disabled={isCancelling}
                  onClick={() => handleDialogOpenChange(false)}
                >
                  {t("cancel.keepRequest")}
                </Button>
                <Button
                  variant="danger"
                  type="button"
                  loading={isCancelling}
                  loadingLabel={t("cancel.confirming")}
                  onClick={() => void handleConfirmCancel()}
                >
                  {isCancelling ? t("cancel.confirming") : t("cancel.confirm")}
                </Button>
              </>
            )}
          >
            <p>{t("cancel.dialogDescription")}</p>
            <p className="cancel-dialog__target">
              <strong>{request.requestNumber}</strong> — {request.title}
            </p>
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void handleConfirmCancel();
              }}
              noValidate
            >
              <TextInput
                id="request-cancel-note"
                label={t("cancel.noteLabel")}
                placeholder={t("cancel.notePlaceholder")}
                value={cancelNote}
                maxLength={MAX_CANCELLATION_NOTE_LENGTH}
                disabled={isCancelling}
                helperText={t("cancel.noteHelper", {
                  count: cancelNote.length,
                  max: MAX_CANCELLATION_NOTE_LENGTH,
                })}
                error={cancelNoteError || undefined}
                onChange={(event) => {
                  setCancelNote(event.target.value);
                  setCancelNoteError("");
                  setCancelError("");
                }}
              />
            </form>
            {cancelError && (
              <p className="form-error" role="alert">
                {cancelError}
              </p>
            )}
          </Dialog>
        </>
      ) : null}
    </section>
  );
}

export function RequestDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { t } = useLanguage();

  if (!isValidUuid(requestId)) {
    return (
      <section
        className="request-detail-panel"
        aria-labelledby="request-detail-feedback-title"
      >
        <Link className="request-detail-back" to="/requests">
          {t("requests.back")}
        </Link>
        <RequestDetailFeedbackPanel
          title={t("requests.invalidTitle")}
          message={t("requests.invalidMessage")}
          action={(
            <Link
              className="ui-button ui-button--outline request-detail-feedback__link"
              to="/requests"
            >
              {t("requests.backToList")}
            </Link>
          )}
        />
      </section>
    );
  }

  const normalizedId = requestId.trim();
  return <RequestDetailView key={normalizedId} requestId={normalizedId} />;
}
