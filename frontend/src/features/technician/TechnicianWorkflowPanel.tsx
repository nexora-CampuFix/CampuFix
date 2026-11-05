import React, { useId, useState } from "react";
import {
  resolveMaintenanceRequest,
  startMaintenanceWork
} from "../../lib/api";
import type { MaintenanceRequestItem } from "../../types/maintenance-request";

export interface TechnicianWorkflowPanelProps {
  request: MaintenanceRequestItem;
  onRequestUpdated: (updated: MaintenanceRequestItem, message: string) => void;
}

export const TechnicianWorkflowPanel: React.FC<
  TechnicianWorkflowPanelProps
> = ({ request, onRequestUpdated }) => {
  const baseId = useId();

  const [startNote, setStartNote] = useState("");
  const [resolutionNotes, setResolutionNotes] = useState("");
  const [resolveStatusNote, setResolveStatusNote] = useState("");
  const [resolutionNotesError, setResolutionNotesError] = useState<
    string | undefined
  >(undefined);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const validateResolutionNotes = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (!trimmed) {
      return "Resolution notes are required when marking maintenance work as resolved.";
    }
    if (trimmed.length > 2000) {
      return "Resolution notes must not exceed 2000 characters.";
    }
    return undefined;
  };

  const handleStartWorkSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const updated = await startMaintenanceWork(request.id, {
        note: startNote.trim() || null
      });
      setStartNote("");
      onRequestUpdated(
        updated,
        `Maintenance work started on "${updated.title}" (Status: ${updated.status}).`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to start maintenance work"
      );
    } finally {
      setBusy(false);
    }
  };

  const handleResolveSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setActionError(null);
    const err = validateResolutionNotes(resolutionNotes);
    if (err) {
      setResolutionNotesError(err);
      return;
    }
    setResolutionNotesError(undefined);
    setBusy(true);

    try {
      const updated = await resolveMaintenanceRequest(request.id, {
        resolutionNotes: resolutionNotes.trim(),
        note: resolveStatusNote.trim() || null
      });
      setResolutionNotes("");
      setResolveStatusNote("");
      onRequestUpdated(
        updated,
        `Request "${updated.title}" marked as RESOLVED. An administrator will verify and close the request.`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error
          ? err.message
          : "Failed to resolve maintenance request"
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-blue-50/50 p-5 rounded-lg border border-blue-200 space-y-5">
      <div className="border-b border-blue-200/70 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Assigned Technician Workflow
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Assigned Technician:{" "}
            <strong className="text-slate-900">
              {request.assignedTechnician?.displayName ?? "Assigned to you"}
            </strong>{" "}
            | Current Status:{" "}
            <strong className="text-slate-900">{request.status}</strong>
          </p>
        </div>
        <span className="inline-flex items-center px-2.5 py-0.5 rounded bg-slate-800 text-white text-xs font-medium">
          Reporter Identity Protected
        </span>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs"
        >
          <strong>Workflow Error:</strong> {actionError}
        </div>
      )}

      {/* 1. Start Work when ASSIGNED */}
      {request.status === "ASSIGNED" && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/start`}
          onSubmit={(e) => void handleStartWorkSubmit(e)}
          className="bg-white p-4 rounded-md border border-blue-200 space-y-4"
        >
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-900">
              Step 1: Start Maintenance Work (ASSIGNED → IN_PROGRESS)
            </legend>
            <label
              htmlFor={`${baseId}-start-note`}
              className="block text-xs font-medium text-slate-700"
            >
              Work Start Note (Optional)
            </label>
            <span
              id={`${baseId}-start-note-hint`}
              className="block text-xs text-slate-500"
            >
              Once started, the request moves to IN_PROGRESS and can no longer
              be cancelled by the submitter.
            </span>
            <input
              id={`${baseId}-start-note`}
              name="note"
              type="text"
              maxLength={1000}
              value={startNote}
              aria-describedby={`${baseId}-start-note-hint`}
              onChange={(e) => setStartNote(e.target.value)}
              className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
            />
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 px-5 py-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {busy ? "Starting Work..." : "Start Maintenance Work"}
            </button>
          </div>
        </form>
      )}

      {/* 2. Record Resolution Notes & Mark Resolved when IN_PROGRESS */}
      {request.status === "IN_PROGRESS" && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/resolve`}
          onSubmit={(e) => void handleResolveSubmit(e)}
          noValidate
          className="bg-white p-4 rounded-md border border-emerald-200 space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-900">
              Step 2: Complete Work &amp; Mark Resolved (IN_PROGRESS → RESOLVED)
            </legend>

            <div>
              <label
                htmlFor={`${baseId}-resolution-notes`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Resolution Notes <span className="text-rose-600">*</span>
              </label>
              <span
                id={`${baseId}-resolution-notes-hint`}
                className="block text-xs text-slate-500 mb-1.5"
              >
                Required (1–2000 characters). Describe the repair performed so
                an administrator can verify and close the request.
              </span>
              <textarea
                id={`${baseId}-resolution-notes`}
                name="resolutionNotes"
                rows={3}
                required
                maxLength={2000}
                value={resolutionNotes}
                aria-invalid={resolutionNotesError ? "true" : undefined}
                aria-describedby={
                  resolutionNotesError
                    ? `${baseId}-resolution-notes-hint ${baseId}-resolution-notes-error`
                    : `${baseId}-resolution-notes-hint`
                }
                onChange={(e) => {
                  setResolutionNotes(e.target.value);
                  if (resolutionNotesError) {
                    setResolutionNotesError(undefined);
                  }
                }}
                onBlur={(e) => {
                  const err = validateResolutionNotes(e.target.value);
                  if (err) {
                    setResolutionNotesError(err);
                  }
                }}
                className="w-full px-3 py-2 text-base rounded border border-slate-300 text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600"
              />
              {resolutionNotesError && (
                <p
                  id={`${baseId}-resolution-notes-error`}
                  className="mt-1 text-xs font-medium text-rose-700"
                >
                  {resolutionNotesError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-resolve-status-note`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Additional Status History Note (Optional)
              </label>
              <input
                id={`${baseId}-resolve-status-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={resolveStatusNote}
                onChange={(e) => setResolveStatusNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 px-5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {busy ? "Marking Resolved..." : "Mark Maintenance Work Resolved"}
            </button>
          </div>
        </form>
      )}

      {/* 3. Status summary when RESOLVED or CLOSED */}
      {request.status === "RESOLVED" && (
        <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
          <div className="font-semibold">
            Work Marked RESOLVED — Awaiting Administrator Verification
          </div>
          <div>
            <strong>Recorded Resolution Notes:</strong>{" "}
            {request.resolutionNotes ?? "—"}
          </div>
          {request.resolvedAt && (
            <div className="text-emerald-700">
              Resolved at: {new Date(request.resolvedAt).toLocaleString()}
            </div>
          )}
        </div>
      )}

      {request.status === "CLOSED" && (
        <div className="p-4 rounded-md bg-slate-100 border border-slate-200 text-xs text-slate-800 space-y-1">
          <div className="font-semibold">
            Request Verified and CLOSED by Administrator
          </div>
          {request.resolutionNotes && (
            <div>
              <strong>Resolution Notes:</strong> {request.resolutionNotes}
            </div>
          )}
          {request.closedAt && (
            <div className="text-slate-600">
              Closed at: {new Date(request.closedAt).toLocaleString()}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
