import React, { useId, useState } from "react";
import {
  approveMaintenanceRequest,
  assignTechnicianToRequest,
  closeMaintenanceRequest,
  reassignTechnicianForRequest,
  rejectMaintenanceRequest,
  reviewMaintenanceRequest,
  updateMaintenanceRequestPriority
} from "../../lib/api";
import type { UserProfile } from "../../types/auth";
import {
  PRIORITY_EDITABLE_STATUSES,
  type MaintenanceRequestItem,
  type RequestPriority
} from "../../types/maintenance-request";

const PRIORITY_CHOICES: ReadonlyArray<{
  value: RequestPriority;
  label: string;
  description: string;
}> = [
  { value: "LOW", label: "LOW", description: "Routine or cosmetic maintenance" },
  { value: "MEDIUM", label: "MEDIUM", description: "Standard campus repair" },
  { value: "HIGH", label: "HIGH", description: "Disrupts room or facility usage" },
  { value: "URGENT", label: "URGENT", description: "Immediate safety or critical issue" }
];

export interface AdminRequestWorkflowPanelProps {
  request: MaintenanceRequestItem;
  activeTechnicians: UserProfile[];
  techniciansLoading: boolean;
  onRequestUpdated: (updated: MaintenanceRequestItem, message: string) => void;
}

export const AdminRequestWorkflowPanel: React.FC<
  AdminRequestWorkflowPanelProps
> = ({
  request,
  activeTechnicians,
  techniciansLoading,
  onRequestUpdated
}) => {
  const baseId = useId();

  // Priority state
  const [selectedPriority, setSelectedPriority] = useState<RequestPriority>(
    request.priority ?? "MEDIUM"
  );
  const [priorityBusy, setPriorityBusy] = useState(false);

  // Review / Approve / Reject state
  const [reviewNote, setReviewNote] = useState("");
  const [approveNote, setApproveNote] = useState("");
  const [rejectReason, setRejectReason] = useState("");
  const [workflowBusy, setWorkflowBusy] = useState(false);

  const eligibleReassignTechnicians = activeTechnicians.filter(
    (tech) => tech.id !== request.assignedTechnicianId
  );

  // Assignment / Reassignment state
  const defaultTechId =
    request.status === "APPROVED"
      ? activeTechnicians[0]?.id ?? ""
      : request.status === "ASSIGNED" || request.status === "IN_PROGRESS"
      ? eligibleReassignTechnicians[0]?.id ?? ""
      : "";

  const [technicianId, setTechnicianId] = useState(defaultTechId);
  const [assignNote, setAssignNote] = useState("");
  const [technicianFieldError, setTechnicianFieldError] = useState<
    string | undefined
  >(undefined);

  // Close state
  const [closeNote, setCloseNote] = useState("");

  // Error state
  const [actionError, setActionError] = useState<string | null>(null);

  const canEditPriority = PRIORITY_EDITABLE_STATUSES.includes(request.status);

  const handlePrioritySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setPriorityBusy(true);
    setActionError(null);
    try {
      const updated = await updateMaintenanceRequestPriority(
        request.id,
        selectedPriority
      );
      onRequestUpdated(
        updated,
        `Priority for "${updated.title}" set to ${updated.priority}.`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to update priority"
      );
    } finally {
      setPriorityBusy(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setWorkflowBusy(true);
    setActionError(null);
    try {
      const updated = await reviewMaintenanceRequest(request.id, {
        note: reviewNote.trim() || null
      });
      setReviewNote("");
      onRequestUpdated(
        updated,
        `Request "${updated.title}" moved to ${updated.status}.`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to mark request under review"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleApproveSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setWorkflowBusy(true);
    setActionError(null);
    try {
      const updated = await approveMaintenanceRequest(request.id, {
        note: approveNote.trim() || null,
        priority: selectedPriority
      });
      setApproveNote("");
      onRequestUpdated(
        updated,
        `Request "${updated.title}" approved (Priority: ${updated.priority ?? "Unset"}).`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to approve request"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleRejectSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setWorkflowBusy(true);
    setActionError(null);
    try {
      const updated = await rejectMaintenanceRequest(request.id, {
        reason: rejectReason.trim() || null
      });
      setRejectReason("");
      onRequestUpdated(
        updated,
        `Request "${updated.title}" has been rejected.`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to reject request"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleAssignSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setActionError(null);
    if (!technicianId) {
      setTechnicianFieldError("Please select an active technician to assign.");
      return;
    }
    setTechnicianFieldError(undefined);
    setWorkflowBusy(true);
    try {
      const updated = await assignTechnicianToRequest(request.id, {
        technicianId,
        note: assignNote.trim() || null
      });
      setAssignNote("");
      onRequestUpdated(
        updated,
        `Assigned technician "${
          updated.assignedTechnician?.displayName ?? technicianId
        }" to request "${updated.title}".`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to assign technician"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleReassignSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setActionError(null);
    if (!technicianId) {
      setTechnicianFieldError(
        "Please select a different active technician for reassignment."
      );
      return;
    }
    setTechnicianFieldError(undefined);
    setWorkflowBusy(true);
    try {
      const updated = await reassignTechnicianForRequest(request.id, {
        technicianId,
        note: assignNote.trim() || null
      });
      setAssignNote("");
      onRequestUpdated(
        updated,
        `Reassigned request "${updated.title}" to "${
          updated.assignedTechnician?.displayName ?? technicianId
        }".`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to reassign technician"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleCloseSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setWorkflowBusy(true);
    setActionError(null);
    try {
      const updated = await closeMaintenanceRequest(request.id, {
        note: closeNote.trim() || null
      });
      setCloseNote("");
      onRequestUpdated(
        updated,
        `Verified resolution and closed request "${updated.title}".`
      );
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : "Failed to close resolved request"
      );
    } finally {
      setWorkflowBusy(false);
    }
  };

  return (
    <div className="bg-slate-50 p-5 rounded-lg border border-slate-200 space-y-6">
      <div className="border-b border-slate-200 pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900">
            Administrator Workflow Actions
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            Enforced by backend state transitions (Current status:{" "}
            <strong className="text-slate-900">{request.status}</strong>).
          </p>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs"
        >
          <strong>Workflow Error:</strong> {actionError}
        </div>
      )}

      {/* 1. Priority Assignment (available on active statuses) */}
      {canEditPriority && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/priority`}
          onSubmit={(e) => void handlePrioritySubmit(e)}
          className="bg-white p-4 rounded-md border border-slate-200 space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-slate-900">
              Set or Update Request Priority
            </legend>
            <p className="text-xs text-slate-500">
              Current priority:{" "}
              <strong>{request.priority ?? "Not assigned yet"}</strong>
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {PRIORITY_CHOICES.map((option) => {
                const radioId = `${baseId}-priority-${option.value}`;
                const checked = selectedPriority === option.value;
                return (
                  <label
                    key={option.value}
                    htmlFor={radioId}
                    className={`flex items-start gap-2.5 p-3 rounded-md border cursor-pointer text-xs transition ${
                      checked
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                        : "border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    }`}
                  >
                    <input
                      id={radioId}
                      type="radio"
                      name="priority"
                      value={option.value}
                      checked={checked}
                      onChange={() => setSelectedPriority(option.value)}
                      className="mt-0.5 accent-indigo-600"
                    />
                    <span>
                      <span className="font-bold block">{option.label}</span>
                      <span className="text-slate-500 block mt-0.5">
                        {option.description}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={priorityBusy || workflowBusy}
              className="min-h-12 px-4 py-2 rounded-md bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold disabled:opacity-50"
            >
              {priorityBusy ? "Saving Priority..." : "Save Priority"}
            </button>
          </div>
        </form>
      )}

      {/* 2. Review & Reject when SUBMITTED */}
      {request.status === "SUBMITTED" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            method="post"
            action={`/api/v1/requests/${request.id}/review`}
            onSubmit={(e) => void handleReviewSubmit(e)}
            className="bg-white p-4 rounded-md border border-slate-200 space-y-3"
          >
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-slate-900">
                Step 1: Begin Administrative Review
              </legend>
              <label
                htmlFor={`${baseId}-review-note`}
                className="block text-xs font-medium text-slate-700"
              >
                Review Note (Optional)
              </label>
              <span
                id={`${baseId}-review-note-hint`}
                className="block text-xs text-slate-500"
              >
                Transitions status from SUBMITTED to UNDER_REVIEW.
              </span>
              <input
                id={`${baseId}-review-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={reviewNote}
                aria-describedby={`${baseId}-review-note-hint`}
                onChange={(e) => setReviewNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </fieldset>
            <button
              type="submit"
              disabled={workflowBusy}
              className="w-full min-h-12 px-4 py-2 rounded-md bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy
                ? "Updating Status..."
                : "Mark Request Under Review"}
            </button>
          </form>

          <form
            method="post"
            action={`/api/v1/requests/${request.id}/reject`}
            onSubmit={(e) => void handleRejectSubmit(e)}
            className="bg-white p-4 rounded-md border border-rose-200 space-y-3"
          >
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-rose-900">
                Reject Submitted Request
              </legend>
              <label
                htmlFor={`${baseId}-reject-submitted-reason`}
                className="block text-xs font-medium text-slate-700"
              >
                Rejection Reason (Optional)
              </label>
              <span
                id={`${baseId}-reject-submitted-hint`}
                className="block text-xs text-slate-500"
              >
                Transitions status from SUBMITTED to REJECTED.
              </span>
              <input
                id={`${baseId}-reject-submitted-reason`}
                name="reason"
                type="text"
                maxLength={1000}
                value={rejectReason}
                aria-describedby={`${baseId}-reject-submitted-hint`}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </fieldset>
            <button
              type="submit"
              disabled={workflowBusy}
              className="w-full min-h-12 px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy ? "Rejecting..." : "Reject Request"}
            </button>
          </form>
        </div>
      )}

      {/* 3. Approve or Reject when UNDER_REVIEW */}
      {request.status === "UNDER_REVIEW" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <form
            method="post"
            action={`/api/v1/requests/${request.id}/approve`}
            onSubmit={(e) => void handleApproveSubmit(e)}
            className="bg-white p-4 rounded-md border border-indigo-200 space-y-3"
          >
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-indigo-950">
                Step 2: Approve Request for Assignment
              </legend>
              <label
                htmlFor={`${baseId}-approve-note`}
                className="block text-xs font-medium text-slate-700"
              >
                Approval Note (Optional)
              </label>
              <span
                id={`${baseId}-approve-note-hint`}
                className="block text-xs text-slate-500"
              >
                Transitions UNDER_REVIEW to APPROVED and applies priority (
                {selectedPriority}).
              </span>
              <input
                id={`${baseId}-approve-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={approveNote}
                aria-describedby={`${baseId}-approve-note-hint`}
                onChange={(e) => setApproveNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </fieldset>
            <button
              type="submit"
              disabled={workflowBusy}
              className="w-full min-h-12 px-4 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy ? "Approving..." : "Approve Maintenance Request"}
            </button>
          </form>

          <form
            method="post"
            action={`/api/v1/requests/${request.id}/reject`}
            onSubmit={(e) => void handleRejectSubmit(e)}
            className="bg-white p-4 rounded-md border border-rose-200 space-y-3"
          >
            <fieldset className="space-y-2">
              <legend className="text-sm font-semibold text-rose-900">
                Reject Request Under Review
              </legend>
              <label
                htmlFor={`${baseId}-reject-review-reason`}
                className="block text-xs font-medium text-slate-700"
              >
                Rejection Reason (Optional)
              </label>
              <span
                id={`${baseId}-reject-review-hint`}
                className="block text-xs text-slate-500"
              >
                Transitions status from UNDER_REVIEW to REJECTED.
              </span>
              <input
                id={`${baseId}-reject-review-reason`}
                name="reason"
                type="text"
                maxLength={1000}
                value={rejectReason}
                aria-describedby={`${baseId}-reject-review-hint`}
                onChange={(e) => setRejectReason(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </fieldset>
            <button
              type="submit"
              disabled={workflowBusy}
              className="w-full min-h-12 px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy ? "Rejecting..." : "Reject Request"}
            </button>
          </form>
        </div>
      )}

      {/* 4. Assign Technician when APPROVED */}
      {request.status === "APPROVED" && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/assign`}
          onSubmit={(e) => void handleAssignSubmit(e)}
          noValidate
          className="bg-white p-4 rounded-md border border-purple-200 space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-purple-950">
              Step 3: Assign Technician (APPROVED → ASSIGNED)
            </legend>
            <div>
              <label
                htmlFor={`${baseId}-assign-tech`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Active Technician <span className="text-rose-600">*</span>
              </label>
              <span
                id={`${baseId}-assign-tech-hint`}
                className="block text-xs text-slate-500 mb-1.5"
              >
                Select one active TECHNICIAN account to take ownership of the
                work.
              </span>
              <select
                id={`${baseId}-assign-tech`}
                name="technicianId"
                required
                disabled={techniciansLoading || workflowBusy}
                value={technicianId}
                aria-invalid={technicianFieldError ? "true" : undefined}
                aria-describedby={
                  technicianFieldError
                    ? `${baseId}-assign-tech-hint ${baseId}-assign-tech-error`
                    : `${baseId}-assign-tech-hint`
                }
                onChange={(e) => {
                  setTechnicianId(e.target.value);
                  if (e.target.value) setTechnicianFieldError(undefined);
                }}
                onBlur={(e) => {
                  if (!e.target.value) {
                    setTechnicianFieldError(
                      "Please select an active technician to assign."
                    );
                  }
                }}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white text-slate-900"
              >
                <option value="">
                  {techniciansLoading
                    ? "Loading active technicians..."
                    : activeTechnicians.length === 0
                    ? "No active technicians found"
                    : "-- Select active technician --"}
                </option>
                {activeTechnicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.displayName} ({tech.email})
                  </option>
                ))}
              </select>
              {technicianFieldError && (
                <p
                  id={`${baseId}-assign-tech-error`}
                  className="mt-1 text-xs font-medium text-rose-700"
                >
                  {technicianFieldError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-assign-note`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Assignment Instructions / Note (Optional)
              </label>
              <input
                id={`${baseId}-assign-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={workflowBusy || techniciansLoading}
              className="min-h-12 px-5 py-2 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy ? "Assigning Technician..." : "Assign Technician"}
            </button>
          </div>
        </form>
      )}

      {/* 5. Reassign Technician when ASSIGNED or IN_PROGRESS */}
      {(request.status === "ASSIGNED" || request.status === "IN_PROGRESS") && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/reassign`}
          onSubmit={(e) => void handleReassignSubmit(e)}
          noValidate
          className="bg-white p-4 rounded-md border border-purple-200 space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-purple-950">
              Reassign Active Technician ({request.status} → ASSIGNED)
            </legend>
            <p className="text-xs text-slate-600">
              Currently assigned technician:{" "}
              <strong>
                {request.assignedTechnician?.displayName ?? "Unknown"}
              </strong>
              . Reassigning replaces the current assignment so only one active
              technician assignment exists.
            </p>

            <div>
              <label
                htmlFor={`${baseId}-reassign-tech`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                New Active Technician <span className="text-rose-600">*</span>
              </label>
              <span
                id={`${baseId}-reassign-tech-hint`}
                className="block text-xs text-slate-500 mb-1.5"
              >
                Choose a different active technician account.
              </span>
              <select
                id={`${baseId}-reassign-tech`}
                name="technicianId"
                required
                disabled={techniciansLoading || workflowBusy}
                value={technicianId}
                aria-invalid={technicianFieldError ? "true" : undefined}
                aria-describedby={
                  technicianFieldError
                    ? `${baseId}-reassign-tech-hint ${baseId}-reassign-tech-error`
                    : `${baseId}-reassign-tech-hint`
                }
                onChange={(e) => {
                  setTechnicianId(e.target.value);
                  if (e.target.value) setTechnicianFieldError(undefined);
                }}
                onBlur={(e) => {
                  if (!e.target.value) {
                    setTechnicianFieldError(
                      "Please select a different active technician for reassignment."
                    );
                  }
                }}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 bg-white text-slate-900"
              >
                <option value="">
                  {techniciansLoading
                    ? "Loading technicians..."
                    : eligibleReassignTechnicians.length === 0
                    ? "No other active technicians available"
                    : "-- Select replacement technician --"}
                </option>
                {eligibleReassignTechnicians.map((tech) => (
                  <option key={tech.id} value={tech.id}>
                    {tech.displayName} ({tech.email})
                  </option>
                ))}
              </select>
              {technicianFieldError && (
                <p
                  id={`${baseId}-reassign-tech-error`}
                  className="mt-1 text-xs font-medium text-rose-700"
                >
                  {technicianFieldError}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-reassign-note`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Reassignment Reason / Note (Optional)
              </label>
              <input
                id={`${baseId}-reassign-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={assignNote}
                onChange={(e) => setAssignNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={workflowBusy || techniciansLoading}
              className="min-h-12 px-5 py-2 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy
                ? "Reassigning Technician..."
                : "Reassign Technician"}
            </button>
          </div>
        </form>
      )}

      {/* 6. Verify & Close when RESOLVED */}
      {request.status === "RESOLVED" && (
        <form
          method="post"
          action={`/api/v1/requests/${request.id}/close`}
          onSubmit={(e) => void handleCloseSubmit(e)}
          className="bg-white p-4 rounded-md border border-emerald-300 space-y-4"
        >
          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-emerald-950">
              Final Step: Verify Resolved Work &amp; Close Request (RESOLVED →
              CLOSED)
            </legend>
            <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
              <div>
                <strong>Technician Resolution Notes:</strong>{" "}
                {request.resolutionNotes ?? "No notes recorded"}
              </div>
              {request.resolvedAt && (
                <div className="text-emerald-700">
                  Resolved at: {new Date(request.resolvedAt).toLocaleString()}
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor={`${baseId}-close-note`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Verification &amp; Closure Note (Optional)
              </label>
              <span
                id={`${baseId}-close-note-hint`}
                className="block text-xs text-slate-500 mb-1.5"
              >
                Confirm that the maintenance work has been verified before
                closing.
              </span>
              <input
                id={`${baseId}-close-note`}
                name="note"
                type="text"
                maxLength={1000}
                value={closeNote}
                aria-describedby={`${baseId}-close-note-hint`}
                onChange={(e) => setCloseNote(e.target.value)}
                className="w-full min-h-12 px-3 py-2 text-base rounded border border-slate-300 text-slate-900"
              />
            </div>
          </fieldset>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={workflowBusy}
              className="min-h-12 px-5 py-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {workflowBusy
                ? "Closing Request..."
                : "Verify Work & Close Request"}
            </button>
          </div>
        </form>
      )}

      {/* Terminal status notice */}
      {(request.status === "CLOSED" ||
        request.status === "REJECTED" ||
        request.status === "CANCELLED") && (
        <div className="p-3 rounded bg-white border border-slate-200 text-xs text-slate-600">
          This request is in a terminal state (
          <strong>{request.status}</strong>). No further administrative workflow
          transitions apply.
        </div>
      )}
    </div>
  );
};
