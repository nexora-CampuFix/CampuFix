import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import {
  assignMaintenanceRequest,
  cancelMaintenanceRequest,
  fetchRequestAttachmentBlob,
  getMaintenanceRequest,
  performAdminRequestWorkflowAction,
  getRequestAssignmentHistory,
  getRequestStatusHistory,
  isSupportedAttachmentMimeType,
  listActiveTechnicians,
  MAX_CANCELLATION_NOTE_LENGTH,
  MAX_RESOLUTION_NOTES_LENGTH,
  RequestApiError,
  resolveTechnicianWork,
  startTechnicianWork,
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

const requestStatusTranslationKeys: Record<MaintenanceRequest["status"], TranslationKey> = {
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
  const location = useLocation();
  const returnTo = location.pathname.startsWith("/admin/")
    ? "/admin/requests"
    : location.pathname.startsWith("/technician/")
      ? "/technician/dashboard"
      : "/requests";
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
  const [pendingAdminAction, setPendingAdminAction] = useState<"review" | "approve" | "reject" | null>(null);
  const [isAdminActionPending, setIsAdminActionPending] = useState(false);
  const [adminActionError, setAdminActionError] = useState("");
  const [adminActionSuccess, setAdminActionSuccess] = useState("");
  const [technicians, setTechnicians] = useState<Awaited<ReturnType<typeof listActiveTechnicians>>>([]);
  const [technicianError, setTechnicianError] = useState<unknown>(null);
  const [technicianRetryKey, setTechnicianRetryKey] = useState(0);
  const [techniciansLoadedKey, setTechniciansLoadedKey] = useState("");
  const [selectedTechnicianId, setSelectedTechnicianId] = useState("");
  const [assignmentDialogOpen, setAssignmentDialogOpen] = useState(false);
  const [isAssigning, setIsAssigning] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const [assignmentSuccess, setAssignmentSuccess] = useState("");
  const [assignmentRefreshWarning, setAssignmentRefreshWarning] = useState(false);
  const [pendingTechnicianAction, setPendingTechnicianAction] = useState<"start" | "resolve" | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [resolutionNotesError, setResolutionNotesError] = useState("");
  const [technicianActionError, setTechnicianActionError] = useState("");
  const [technicianActionSuccess, setTechnicianActionSuccess] = useState("");
  const [technicianActionRefreshWarning, setTechnicianActionRefreshWarning] = useState(false);
  const [isTechnicianActionPending, setIsTechnicianActionPending] = useState(false);
  const [historyReloadKey, setHistoryReloadKey] = useState(0);
  const activeRequestSeqRef = useRef(0);
  const cancellationLock = useRef(false);
  const adminActionLock = useRef(false);
  const assignmentLock = useRef(false);
  const technicianActionLock = useRef(false);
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

  const isAdminRoute = location.pathname.startsWith("/admin/");
  const isTechnicianRoute = location.pathname.startsWith("/technician/") && profile?.role === "TECHNICIAN";
  const canAssignRequest = isAdminRoute && profile?.role === "ADMIN" &&
    request?.status === "APPROVED" && !request.assignedTechnicianId;
  const technicianQueryKey = `${request?.id ?? ""}:${technicianRetryKey}`;
  useEffect(() => {
    if (!canAssignRequest || !request) return;
    const controller = new AbortController();
    let active = true;
    void getAccessToken()
      .then((accessToken) => listActiveTechnicians(accessToken, controller.signal))
      .then((result) => {
        if (active && !controller.signal.aborted) {
          setTechnicians(result);
          setSelectedTechnicianId("");
          setTechnicianError(null);
        }
      })
      .catch((caughtError: unknown) => {
        if (
          active && !controller.signal.aborted &&
          !(caughtError instanceof DOMException && caughtError.name === "AbortError")
        ) {
          setTechnicianError(caughtError);
        }
      })
      .finally(() => {
        if (active && !controller.signal.aborted) setTechniciansLoadedKey(technicianQueryKey);
      });
    return () => { active = false; controller.abort(); };
  }, [canAssignRequest, getAccessToken, request, technicianQueryKey]);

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

  function getTechnicianActionErrorMessage(caughtError: unknown): string {
    if (caughtError instanceof RequestApiError) {
      if (caughtError.status === 401) return t("technicianWork.sessionExpired");
      if (caughtError.status === 403) return t("technicianWork.notAssigned");
      if (caughtError.status === 404) return t("technicianWork.notFound");
      if (caughtError.status === 409) return t("technicianWork.conflict");
      if (caughtError.code === "INVALID_STATUS_TRANSITION") return t("technicianWork.statusChanged");
      if (caughtError.code === "VALIDATION_ERROR") return t("technicianWork.validationError");
    }
    return caughtError instanceof Error && caughtError.message
      ? caughtError.message
      : t("technicianWork.error");
  }

  async function refreshTechnicianRequest(accessToken?: string) {
    if (!request) return;
    try {
      const token = accessToken ?? await getAccessToken();
      const refreshedRequest = await getMaintenanceRequest(token, request.id);
      setRequest(refreshedRequest);
      setHistoryReloadKey((current) => current + 1);
    } catch (caughtError: unknown) {
      if (
        caughtError instanceof RequestApiError &&
        [401, 403, 404].includes(caughtError.status ?? 0)
      ) {
        setRequest(null);
        setErrorState(classifyRequestDetailError(caughtError));
      } else {
        setTechnicianActionRefreshWarning(true);
      }
    }
  }

  async function handleConfirmTechnicianAction() {
    if (!request || !pendingTechnicianAction || technicianActionLock.current || isTechnicianActionPending) return;

    const trimmedNotes = resolutionNotes.trim();
    if (
      pendingTechnicianAction === "resolve" &&
      (trimmedNotes.length < 1 || trimmedNotes.length > MAX_RESOLUTION_NOTES_LENGTH)
    ) {
      setResolutionNotesError(t("technicianWork.resolutionNotesError"));
      return;
    }

    technicianActionLock.current = true;
    setIsTechnicianActionPending(true);
    setTechnicianActionError("");
    setResolutionNotesError("");
    setTechnicianActionSuccess("");
    setTechnicianActionRefreshWarning(false);

    try {
      const accessToken = await getAccessToken();
      const updatedRequest = pendingTechnicianAction === "start"
        ? await startTechnicianWork(accessToken, request.id)
        : await resolveTechnicianWork(accessToken, request.id, trimmedNotes);
      let persistedRequest = updatedRequest;
      try {
        persistedRequest = await getMaintenanceRequest(accessToken, request.id);
      } catch (refreshError: unknown) {
        if (
          refreshError instanceof RequestApiError &&
          [401, 403, 404].includes(refreshError.status ?? 0)
        ) {
          setRequest(null);
          setErrorState(classifyRequestDetailError(refreshError));
          setPendingTechnicianAction(null);
          return;
        }
        setTechnicianActionRefreshWarning(true);
      }
      // Both values come from successful backend responses; no status is set optimistically.
      setRequest(persistedRequest);
      setHistoryReloadKey((current) => current + 1);
      setTechnicianActionSuccess(t("technicianWork.updatedStatus", {
        status: t(requestStatusTranslationKeys[persistedRequest.status]),
      }));
      setPendingTechnicianAction(null);
      setResolutionNotes("");
    } catch (caughtError: unknown) {
      setTechnicianActionError(getTechnicianActionErrorMessage(caughtError));
      if (
        caughtError instanceof RequestApiError &&
        (caughtError.status === 409 || caughtError.code === "INVALID_STATUS_TRANSITION")
      ) {
        setPendingTechnicianAction(null);
        await refreshTechnicianRequest();
      } else if (
        caughtError instanceof RequestApiError &&
        [401, 403, 404].includes(caughtError.status ?? 0)
      ) {
        setRequest(null);
        setErrorState(classifyRequestDetailError(caughtError));
      } else if (
        caughtError instanceof Error &&
        /session.*expired|sign in again|could not be refreshed/i.test(caughtError.message)
      ) {
        setRequest(null);
        setErrorState({ kind: "unauthorized" });
      }
    } finally {
      technicianActionLock.current = false;
      setIsTechnicianActionPending(false);
    }
  }

  async function handleConfirmAdminAction() {
    if (!request || !pendingAdminAction || adminActionLock.current) return;
    adminActionLock.current = true;
    setIsAdminActionPending(true);
    setAdminActionError("");
    setAdminActionSuccess("");
    try {
      const accessToken = await getAccessToken();
      const updatedRequest = await performAdminRequestWorkflowAction(
        accessToken,
        request.id,
        pendingAdminAction,
      );
      setRequest((current) =>
        current && haveSameAttachments(current.attachments, updatedRequest.attachments)
          ? { ...updatedRequest, attachments: current.attachments }
          : updatedRequest,
      );
      const statusKey: TranslationKey = updatedRequest.status === "UNDER_REVIEW"
        ? "status.underReview"
        : updatedRequest.status === "APPROVED"
          ? "status.approved"
          : "status.rejected";
      setAdminActionSuccess(t("adminWorkflow.success", { status: t(statusKey) }));
      setPendingAdminAction(null);
    } catch (caughtError: unknown) {
      setAdminActionError(
        caughtError instanceof Error && caughtError.message
          ? caughtError.message
          : t("adminWorkflow.error"),
      );
    } finally {
      adminActionLock.current = false;
      setIsAdminActionPending(false);
    }
  }

  function getAssignmentErrorMessage(caughtError: unknown): string {
    if (caughtError instanceof RequestApiError) {
      if (caughtError.status === 401) return t("adminAssignment.unauthorized");
      if (caughtError.status === 403) return t("adminAssignment.forbidden");
      if (caughtError.status === 404) return t("adminAssignment.notFound");
      if (caughtError.status === 409) return t("adminAssignment.conflict");
      if (caughtError.status === 400) return t("adminAssignment.invalid");
    }
    return caughtError instanceof Error && caughtError.message
      ? caughtError.message
      : t("adminAssignment.error");
  }

  async function handleConfirmAssignment() {
    const technician = technicians.find((item) => item.id === selectedTechnicianId);
    if (
      !request || !canAssignRequest || !technician ||
      assignmentLock.current || isAssigning
    ) return;

    assignmentLock.current = true;
    setIsAssigning(true);
    setAssignmentError("");
    setAssignmentSuccess("");
    setAssignmentRefreshWarning(false);
    try {
      const accessToken = await getAccessToken();
      const assignedRequest = await assignMaintenanceRequest(
        accessToken,
        request.id,
        technician.id,
      );
      setRequest(assignedRequest);
      setAssignmentSuccess(t("adminAssignment.success", {
        technician: assignedRequest.assignedTechnician?.displayName ?? technician.displayName,
      }));
      setAssignmentDialogOpen(false);
      setSelectedTechnicianId("");
      try {
        const refreshedRequest = await getMaintenanceRequest(accessToken, request.id);
        setRequest(refreshedRequest);
      } catch {
        setAssignmentRefreshWarning(true);
      }
    } catch (caughtError: unknown) {
      setAssignmentError(getAssignmentErrorMessage(caughtError));
      if (caughtError instanceof RequestApiError && caughtError.status === 409) {
        try {
          const refreshedRequest = await getMaintenanceRequest(await getAccessToken(), request.id);
          setRequest(refreshedRequest);
        } catch {
          // Keep the persisted details already on screen and leave the conflict message visible.
        }
      }
    } finally {
      assignmentLock.current = false;
      setIsAssigning(false);
    }
  }

  function adminActionLabel(action: "review" | "approve" | "reject"): string {
    return t(`adminWorkflow.${action}` as TranslationKey);
  }

  const techniciansLoading = canAssignRequest && techniciansLoadedKey !== technicianQueryKey;
  const selectedTechnician = technicians.find((item) => item.id === selectedTechnicianId) ?? null;
  const technicianRequestUnauthorized = technicianError instanceof RequestApiError && technicianError.status === 401;

  const canCancel = request ? canCancelMaintenanceRequest(request, profile) : false;
  const isAdmin = profile?.role === "ADMIN" && location.pathname.startsWith("/admin/");
  const canStartTechnicianWork = isTechnicianRoute && request?.status === "ASSIGNED";
  const canResolveTechnicianWork = isTechnicianRoute && request?.status === "IN_PROGRESS";
  const canReview = isAdmin && request?.status === "SUBMITTED";
  const canApprove = isAdmin && request?.status === "UNDER_REVIEW";
  const canReject = isAdmin && (request?.status === "SUBMITTED" || request?.status === "UNDER_REVIEW");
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
      <Link className="request-detail-back" to={returnTo}>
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
              <Link className="ui-button ui-button--outline request-detail-feedback__link" to={returnTo}>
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
              <Link className="ui-button ui-button--outline request-detail-feedback__link" to={returnTo}>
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
            {request.assignedTechnicianId && (
              <div>
                <dt>{t("adminAssignment.assignedTechnician")}</dt>
                <dd>{request.assignedTechnician?.displayName ?? t("adminAssignment.technicianUnavailable")}</dd>
              </div>
            )}
          </dl>

          {request.assignedTechnicianId && (
            <p className="form-message" role="note">{t("adminAssignment.requesterLock")}</p>
          )}

          {assignmentSuccess && <p className="request-detail-notice" role="status">{assignmentSuccess}</p>}
          {assignmentRefreshWarning && <p className="form-message" role="status">{t("adminAssignment.refreshWarning")}</p>}

          {canAssignRequest && (
            <section className="admin-assignment" aria-labelledby="admin-assignment-title">
              <h2 id="admin-assignment-title">{t("adminAssignment.title")}</h2>
              <p>{t("adminAssignment.description")}</p>
              {techniciansLoading ? (
                <p className="requests-state" role="status">{t("adminAssignment.loadingTechnicians")}</p>
              ) : technicianError ? (
                <div className="requests-state requests-state--error" role="alert">
                  <p>{getAssignmentErrorMessage(technicianError)}</p>
                  {technicianRequestUnauthorized ? (
                    <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link>
                  ) : (
                    <Button variant="secondary" type="button" onClick={() => { setTechnicianError(null); setTechnicianRetryKey((value) => value + 1); }}>{t("adminAssignment.retryTechnicians")}</Button>
                  )}
                </div>
              ) : technicians.length === 0 ? (
                <p className="requests-state" role="status">{t("adminAssignment.noTechnicians")}</p>
              ) : (
                <div className="admin-assignment__controls">
                  <div className="form-field">
                    <label htmlFor="admin-assignment-technician">{t("adminAssignment.selectTechnician")}</label>
                    <select
                      id="admin-assignment-technician"
                      value={selectedTechnicianId}
                      disabled={isAssigning}
                      onChange={(event) => setSelectedTechnicianId(event.target.value)}
                    >
                      <option value="">{t("adminAssignment.chooseTechnician")}</option>
                      {technicians.map((technician) => (
                        <option key={technician.id} value={technician.id}>
                          {technician.displayName} — {technician.email}
                        </option>
                      ))}
                    </select>
                  </div>
                  <Button
                    variant="primary"
                    type="button"
                    disabled={!selectedTechnician || isAssigning}
                    onClick={() => { setAssignmentError(""); setAssignmentDialogOpen(true); }}
                  >
                    {t("adminAssignment.assign")}
                  </Button>
                </div>
              )}
              {assignmentError && (
                <div className="form-error" role="alert">
                  <p>{assignmentError}</p>
                  {assignmentError === t("adminAssignment.unauthorized") && (
                    <Link to="/login">{t("route.returnToSignIn")}</Link>
                  )}
                </div>
              )}
            </section>
          )}

          <RequestAttachmentsSection
            key={request.id}
            requestId={request.id}
            attachments={request.attachments}
            language={language}
          />

          <RequestHistorySection
            key={`${request.id}:${request.status}:${historyReloadKey}`}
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

          {adminActionSuccess && <p className="request-detail-notice" role="status">{adminActionSuccess}</p>}
          {adminActionError && <p className="form-error" role="alert">{adminActionError}</p>}

          {technicianActionSuccess && <p className="request-detail-notice" role="status">{technicianActionSuccess}</p>}
          {technicianActionRefreshWarning && <p className="form-message" role="status">{t("technicianWork.refreshWarning")}</p>}
          {technicianActionError && pendingTechnicianAction === null && <p className="form-error" role="alert">{technicianActionError}</p>}

          {(canStartTechnicianWork || canResolveTechnicianWork) && (
            <section className="technician-work-actions" aria-labelledby="technician-work-actions-title">
              <div>
                <h2 id="technician-work-actions-title">{t("technicianWork.actionsTitle")}</h2>
                <p>{canStartTechnicianWork ? t("technicianWork.startDescription") : t("technicianWork.resolveDescription")}</p>
              </div>
              {canStartTechnicianWork ? (
                <Button variant="secondary" type="button" onClick={() => { setTechnicianActionError(""); setPendingTechnicianAction("start"); }}>
                  {t("technicianWork.start")}
                </Button>
              ) : (
                <Button variant="primary" type="button" onClick={() => { setTechnicianActionError(""); setResolutionNotesError(""); setPendingTechnicianAction("resolve"); }}>
                  {t("technicianWork.resolve")}
                </Button>
              )}
            </section>
          )}

          {(canReview || canApprove || canReject) && (
            <div className="request-detail-actions" aria-label={t("adminWorkflow.actions")}>
              {canReview && <Button variant="secondary" type="button" onClick={() => { setAdminActionError(""); setPendingAdminAction("review"); }}>{t("adminWorkflow.review")}</Button>}
              {canApprove && <Button variant="primary" type="button" onClick={() => { setAdminActionError(""); setPendingAdminAction("approve"); }}>{t("adminWorkflow.approve")}</Button>}
              {canReject && <Button variant="danger" type="button" onClick={() => { setAdminActionError(""); setPendingAdminAction("reject"); }}>{t("adminWorkflow.reject")}</Button>}
            </div>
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

          <Dialog
            open={pendingAdminAction !== null}
            title={t("adminWorkflow.confirmTitle", { action: pendingAdminAction ? adminActionLabel(pendingAdminAction).toLowerCase() : "" })}
            closeLabel={t("dialog.close")}
            onOpenChange={(open) => { if (!open && !isAdminActionPending) setPendingAdminAction(null); }}
            dismissible={!isAdminActionPending}
            actions={(
              <>
                <Button variant="outline" type="button" disabled={isAdminActionPending} onClick={() => setPendingAdminAction(null)}>{t("adminWorkflow.cancel")}</Button>
                <Button variant={pendingAdminAction === "reject" ? "danger" : "primary"} type="button" loading={isAdminActionPending} loadingLabel={t("adminWorkflow.processing")} onClick={() => void handleConfirmAdminAction()}>{isAdminActionPending ? t("adminWorkflow.processing") : pendingAdminAction ? adminActionLabel(pendingAdminAction) : t("adminWorkflow.confirm")}</Button>
              </>
            )}
          >
            <p>{t("adminWorkflow.confirmDescription", { action: pendingAdminAction ? adminActionLabel(pendingAdminAction).toLowerCase() : "" })}</p>
            <p className="cancel-dialog__target"><strong>{request.requestNumber}</strong> — {request.title}</p>
          </Dialog>

          <Dialog
            open={assignmentDialogOpen}
            title={t("adminAssignment.confirmTitle")}
            closeLabel={t("dialog.close")}
            onOpenChange={(open) => { if (!open && !isAssigning) setAssignmentDialogOpen(false); }}
            dismissible={!isAssigning}
            actions={(
              <>
                <Button variant="outline" type="button" disabled={isAssigning} onClick={() => setAssignmentDialogOpen(false)}>{t("adminAssignment.cancel")}</Button>
                <Button variant="primary" type="button" loading={isAssigning} loadingLabel={t("adminAssignment.assigning")} disabled={!selectedTechnician} onClick={() => void handleConfirmAssignment()}>{isAssigning ? t("adminAssignment.assigning") : t("adminAssignment.confirm")}</Button>
              </>
            )}
          >
            <p>{t("adminAssignment.confirmDescription")}</p>
            <p className="cancel-dialog__target"><strong>{request.requestNumber}</strong> — {request.title}</p>
            {selectedTechnician && <p className="cancel-dialog__target"><strong>{selectedTechnician.displayName}</strong> — {selectedTechnician.email}</p>}
          </Dialog>

          <Dialog
            open={pendingTechnicianAction !== null}
            title={pendingTechnicianAction === "start" ? t("technicianWork.startTitle") : t("technicianWork.resolveTitle")}
            closeLabel={t("dialog.close")}
            onOpenChange={(open) => { if (!open && !isTechnicianActionPending) setPendingTechnicianAction(null); }}
            dismissible={!isTechnicianActionPending}
            actions={(
              <>
                <Button variant="outline" type="button" disabled={isTechnicianActionPending} onClick={() => setPendingTechnicianAction(null)}>{t("technicianWork.cancel")}</Button>
                <Button
                  variant="primary"
                  type="button"
                  loading={isTechnicianActionPending}
                  loadingLabel={t("technicianWork.submitting")}
                  onClick={() => void handleConfirmTechnicianAction()}
                >
                  {isTechnicianActionPending ? t("technicianWork.submitting") : pendingTechnicianAction === "start" ? t("technicianWork.confirmStart") : t("technicianWork.confirmResolve")}
                </Button>
              </>
            )}
          >
            <p>{pendingTechnicianAction === "start" ? t("technicianWork.startConfirmDescription") : t("technicianWork.resolveConfirmDescription")}</p>
            <p className="cancel-dialog__target"><strong>{request.requestNumber}</strong> — {request.title}</p>
            {pendingTechnicianAction === "resolve" && (
              <div className="form-field">
                <label htmlFor="technician-resolution-notes">{t("technicianWork.resolutionNotes")}</label>
                <textarea
                  id="technician-resolution-notes"
                  value={resolutionNotes}
                  required
                  maxLength={MAX_RESOLUTION_NOTES_LENGTH}
                  disabled={isTechnicianActionPending}
                  aria-invalid={resolutionNotesError ? true : undefined}
                  aria-describedby={resolutionNotesError ? "technician-resolution-error" : "technician-resolution-help"}
                  onChange={(event) => {
                    setResolutionNotes(event.target.value);
                    setResolutionNotesError("");
                    setTechnicianActionError("");
                  }}
                />
                <span className="field-helper" id="technician-resolution-help">
                  {t("technicianWork.resolutionNotesHelper", { count: resolutionNotes.length, max: MAX_RESOLUTION_NOTES_LENGTH })}
                </span>
                {resolutionNotesError && <span className="field-error" id="technician-resolution-error">{resolutionNotesError}</span>}
              </div>
            )}
            {technicianActionError && pendingTechnicianAction !== null && <p className="form-error" role="alert">{technicianActionError}</p>}
          </Dialog>
        </>
      ) : null}
    </section>
  );
}

export function RequestDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const location = useLocation();
  const returnTo = location.pathname.startsWith("/admin/")
    ? "/admin/requests"
    : location.pathname.startsWith("/technician/")
      ? "/technician/dashboard"
      : "/requests";
  const { t } = useLanguage();

  if (!isValidUuid(requestId)) {
    return (
      <section
        className="request-detail-panel"
        aria-labelledby="request-detail-feedback-title"
      >
        <Link className="request-detail-back" to={returnTo}>
          {t("requests.back")}
        </Link>
        <RequestDetailFeedbackPanel
          title={t("requests.invalidTitle")}
          message={t("requests.invalidMessage")}
          action={(
            <Link
              className="ui-button ui-button--outline request-detail-feedback__link"
              to={returnTo}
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
