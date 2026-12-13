import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useAuth } from "../../auth/AuthContext";
import {
  cancelMaintenanceRequest,
  getMaintenanceRequest,
  MAX_CANCELLATION_NOTE_LENGTH,
} from "../api/requestsApi";
import { canCancelMaintenanceRequest } from "../status";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { Button } from "../../../components/ui/Button";
import { Dialog } from "../../../components/ui/Dialog";
import { TextInput } from "../../../components/ui/TextInput";
import type { MaintenanceRequest } from "../types";
import { useLanguage } from "../../../lib/LanguageContext";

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

export function RequestDetailPage() {
  const { requestId } = useParams<{ requestId: string }>();
  const { getAccessToken, profile } = useAuth();
  const { language, t } = useLanguage();
  const [request, setRequest] = useState<MaintenanceRequest | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [cancelDialogOpen, setCancelDialogOpen] = useState(false);
  const [cancelNote, setCancelNote] = useState("");
  const [cancelNoteError, setCancelNoteError] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelSuccess, setCancelSuccess] = useState("");
  const [isCancelling, setIsCancelling] = useState(false);
  const cancellationLock = useRef(false);
  const successNoticeRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!requestId) {
      queueMicrotask(() => {
        setLoading(false);
        setError(t("requests.detailError"));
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
          setCancelSuccess("");
          setCancelError("");
          setCancelNoteError("");
          setCancelDialogOpen(false);
        }
      })
      .catch((caughtError: unknown) => {
        if (active) {
          setRequest(null);
          setError(caughtError instanceof Error ? caughtError.message : t("requests.detailError"));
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
  }, [getAccessToken, requestId, retryKey, t]);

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
      setRequest(updatedRequest);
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

  return (
    <section className="request-detail-panel" aria-labelledby="request-detail-title">
      <Link className="request-detail-back" to="/requests">
        {t("requests.back")}
      </Link>

      {loading ? (
        <p className="requests-state" role="status">{t("requests.detailLoading")}</p>
      ) : error ? (
        <div className="requests-state requests-state--error" role="alert">
          <p>{error}</p>
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setLoading(true);
              setError("");
              setRetryKey((current) => current + 1);
            }}
          >
            {t("requests.tryAgainDetail")}
          </Button>
        </div>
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
            <div>
              <dt>{t("requests.description")}</dt>
              <dd>{request.description}</dd>
            </div>
            <div>
              <dt>{t("requests.category")}</dt>
              <dd>{request.category.name}</dd>
            </div>
            <div>
              <dt>{t("requests.location")}</dt>
              <dd>
                {[
                  request.campus.name,
                  request.block?.name,
                  request.floor ? t("requests.floor", { name: request.floor.name }) : null,
                  request.room ? t("requests.room", { name: request.room.name }) : null,
                  request.additionalLocationDetails,
                ].filter((value): value is string => Boolean(value)).join(" / ") || t("requests.notProvided")}
              </dd>
            </div>
            <div>
              <dt>{t("requests.submitted")}</dt>
              <dd>
                <time dateTime={request.createdAt}>
                  {formatDateTime(request.createdAt, language)}
                </time>
              </dd>
            </div>
          </dl>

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
