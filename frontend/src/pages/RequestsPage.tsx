import React, { useEffect, useId, useRef, useState } from "react";
import { AdminRequestWorkflowPanel } from "../features/admin/AdminRequestWorkflowPanel";
import { useAuth } from "../features/auth/AuthContext";
import { LocationSelector } from "../features/reference-data/LocationSelector";
import { TechnicianWorkflowPanel } from "../features/technician/TechnicianWorkflowPanel";
import {
  cancelMaintenanceRequest,
  createMaintenanceRequest,
  fetchCampuses,
  fetchCategories,
  fetchMaintenanceRequestById,
  fetchMaintenanceRequests,
  fetchUsers
} from "../lib/api";
import type { UserProfile } from "../types/auth";
import type {
  Campus,
  LocationSelectionValue,
  MaintenanceCategory
} from "../types/reference-data";
import {
  CANCELLABLE_STATUSES,
  type MaintenanceRequestItem,
  type PaginationMeta,
  type RequestPriority,
  type RequestStatus
} from "../types/maintenance-request";

const STATUS_OPTIONS: RequestStatus[] = [
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED",
  "ASSIGNED",
  "IN_PROGRESS",
  "RESOLVED",
  "CLOSED",
  "REJECTED",
  "CANCELLED"
];

const PRIORITY_OPTIONS: RequestPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

function getStatusBadgeClass(status: RequestStatus): string {
  switch (status) {
    case "SUBMITTED":
      return "bg-sky-100 text-sky-800";
    case "UNDER_REVIEW":
      return "bg-amber-100 text-amber-800";
    case "APPROVED":
      return "bg-indigo-100 text-indigo-800";
    case "ASSIGNED":
      return "bg-purple-100 text-purple-800";
    case "IN_PROGRESS":
      return "bg-blue-100 text-blue-800";
    case "RESOLVED":
      return "bg-emerald-100 text-emerald-800";
    case "CLOSED":
      return "bg-slate-200 text-slate-800";
    case "REJECTED":
      return "bg-rose-100 text-rose-800";
    case "CANCELLED":
      return "bg-slate-100 text-slate-600";
  }
}

export const RequestsPage: React.FC = () => {
  const { profile } = useAuth();
  const baseId = useId();
  const cancelDialogRef = useRef<HTMLDialogElement | null>(null);

  const isStudentStaff = profile?.role === "STUDENT" || profile?.role === "STAFF";
  const isAdmin = profile?.role === "ADMIN";
  const isTechnician = profile?.role === "TECHNICIAN";

  // Submission form state (STUDENT / STAFF only)
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [locationSelection, setLocationSelection] =
    useState<LocationSelectionValue>({
      campusId: "",
      blockId: null,
      floorId: null,
      roomId: null,
      additionalLocationDetails: "",
      categoryId: ""
    });
  const [fieldErrors, setFieldErrors] = useState<{
    title?: string;
    description?: string;
    campusId?: string;
    blockId?: string;
    categoryId?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Filter & Pagination state
  const [campuses, setCampuses] = useState<Campus[]>([]);
  const [categories, setCategories] = useState<MaintenanceCategory[]>([]);
  const [statusFilter, setStatusFilter] = useState<RequestStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<RequestPriority | "">(
    ""
  );
  const [campusFilter, setCampusFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [limit] = useState(10);
  const [refreshTick, setRefreshTick] = useState(0);

  // List & Detail state
  const [requests, setRequests] = useState<MaintenanceRequestItem[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1
  });
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [selectedRequest, setSelectedRequest] =
    useState<MaintenanceRequestItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Cancellation & Workflow feedback state
  const [cancelNote, setCancelNote] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [cancelFeedback, setCancelFeedback] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [workflowFeedback, setWorkflowFeedback] = useState<string | null>(null);

  // Admin active technicians lookup for assignment/reassignment
  const [activeTechnicians, setActiveTechnicians] = useState<UserProfile[]>([]);
  const [techniciansLoading, setTechniciansLoading] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;

    async function loadActiveTechnicians() {
      setTechniciansLoading(true);
      try {
        const res = await fetchUsers({
          role: "TECHNICIAN",
          accountStatus: "ACTIVE",
          limit: 100
        });
        if (!ignore) {
          setActiveTechnicians(res.users);
        }
      } catch {
        if (!ignore) {
          setActiveTechnicians([]);
        }
      } finally {
        if (!ignore) {
          setTechniciansLoading(false);
        }
      }
    }

    void loadActiveTechnicians();

    return () => {
      ignore = true;
    };
  }, [isAdmin, refreshTick]);

  useEffect(() => {
    let ignore = false;
    Promise.all([fetchCampuses(false), fetchCategories(false)])
      .then(([campusList, categoryList]) => {
        if (ignore) return;
        setCampuses(campusList);
        setCategories(categoryList);
      })
      .catch(() => {
        // Non-blocking filter lookup error
      });
    return () => {
      ignore = true;
    };
  }, []);

  useEffect(() => {
    let ignore = false;

    async function loadRequests() {
      setListLoading(true);
      setListError(null);
      try {
        const res = await fetchMaintenanceRequests({
          status: statusFilter,
          priority: priorityFilter,
          campusId: campusFilter || undefined,
          categoryId: categoryFilter || undefined,
          search: searchQuery || undefined,
          page,
          limit
        });
        if (ignore) return;
        setRequests(res.requests);
        setMeta(res.meta);
        setSelectedRequest((prev) => {
          if (!prev) return null;
          return res.requests.find((r) => r.id === prev.id) ?? prev;
        });
      } catch (err: unknown) {
        if (!ignore) {
          setListError(
            err instanceof Error
              ? err.message
              : "Failed to load maintenance requests"
          );
        }
      } finally {
        if (!ignore) {
          setListLoading(false);
        }
      }
    }

    void loadRequests();

    return () => {
      ignore = true;
    };
  }, [
    statusFilter,
    priorityFilter,
    campusFilter,
    categoryFilter,
    searchQuery,
    page,
    limit,
    refreshTick
  ]);

  const validateTitleField = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (trimmed.length < 5) {
      return "Title must be at least 5 characters.";
    }
    if (trimmed.length > 120) {
      return "Title must not exceed 120 characters.";
    }
    return undefined;
  };

  const validateDescriptionField = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (trimmed.length < 20) {
      return "Description must be at least 20 characters.";
    }
    if (trimmed.length > 2000) {
      return "Description must not exceed 2000 characters.";
    }
    return undefined;
  };

  const handleSubmitRequest = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitSuccess(null);
    setSubmitError(null);

    const nextErrors: {
      title?: string;
      description?: string;
      campusId?: string;
      blockId?: string;
      categoryId?: string;
    } = {
      title: validateTitleField(title),
      description: validateDescriptionField(description),
      campusId: !locationSelection.campusId
        ? "Please select a campus."
        : undefined,
      blockId: !locationSelection.blockId
        ? "Please select a building."
        : undefined,
      categoryId: !locationSelection.categoryId
        ? "Please select a maintenance category."
        : undefined
    };

    setFieldErrors(nextErrors);
    if (
      nextErrors.title ||
      nextErrors.description ||
      nextErrors.campusId ||
      nextErrors.blockId ||
      nextErrors.categoryId
    ) {
      return;
    }

    setSubmitting(true);
    try {
      const created = await createMaintenanceRequest({
        title: title.trim(),
        description: description.trim(),
        categoryId: locationSelection.categoryId || "",
        campusId: locationSelection.campusId,
        blockId: locationSelection.blockId || "",
        floorId: locationSelection.floorId,
        roomId: locationSelection.roomId,
        additionalLocationDetails:
          locationSelection.additionalLocationDetails.trim() || null
      });

      setTitle("");
      setDescription("");
      setFieldErrors({});
      setSubmitSuccess(
        `Request ${created.requestNumber} ("${created.title}") submitted with status ${created.status} and priority ${created.priority ?? "MEDIUM"}.`
      );
      setSelectedRequest(created);
      setPage(1);
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : "Failed to submit maintenance request"
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectRequest = async (requestId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    setCancelFeedback(null);
    setCancelError(null);
    setWorkflowFeedback(null);
    try {
      const detail = await fetchMaintenanceRequestById(requestId);
      setSelectedRequest(detail);
    } catch (err: unknown) {
      setDetailError(
        err instanceof Error ? err.message : "Failed to load request details"
      );
    } finally {
      setDetailLoading(false);
    }
  };

  const handleWorkflowUpdated = (
    updated: MaintenanceRequestItem,
    message: string
  ) => {
    setSelectedRequest(updated);
    setWorkflowFeedback(message);
    setRefreshTick((t) => t + 1);
  };

  const openCancelDialog = () => {
    setCancelNote("");
    setCancelError(null);
    cancelDialogRef.current?.showModal();
  };

  const closeCancelDialog = () => {
    cancelDialogRef.current?.close();
  };

  const handleConfirmCancel = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!selectedRequest) return;

    setCancelling(true);
    setCancelError(null);
    setCancelFeedback(null);

    try {
      const updated = await cancelMaintenanceRequest(
        selectedRequest.id,
        cancelNote.trim() || null
      );
      setSelectedRequest(updated);
      setCancelFeedback("Maintenance request has been cancelled.");
      closeCancelDialog();
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setCancelError(
        err instanceof Error
          ? err.message
          : "Failed to cancel maintenance request"
      );
    } finally {
      setCancelling(false);
    }
  };

  const canCancelSelected =
    isStudentStaff &&
    selectedRequest !== null &&
    CANCELLABLE_STATUSES.includes(selectedRequest.status);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Maintenance Requests
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {isStudentStaff &&
              "Submit new campus maintenance requests, track your submitted requests, and cancel eligible requests before work starts."}
            {isAdmin &&
              "Review, approve or reject, prioritize, assign or reassign technicians, verify resolved work, and close campus maintenance requests."}
            {isTechnician &&
              "View maintenance requests assigned to you, start maintenance work, and record resolution notes."}
          </p>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">
          Role: {profile?.role}
        </span>
      </div>

      {/* Centralized Live Regions for Accessibility */}
      <div role="status" aria-live="polite" aria-atomic="true">
        {submitSuccess && (
          <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm">
            <strong>Success:</strong> {submitSuccess}
          </div>
        )}
        {cancelFeedback && (
          <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm mt-2">
            <strong>Updated:</strong> {cancelFeedback}
          </div>
        )}
        {workflowFeedback && (
          <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm mt-2">
            <strong>Workflow Updated:</strong> {workflowFeedback}
          </div>
        )}
      </div>

      {(submitError || listError || detailError) && (
        <div
          role="alert"
          className="p-4 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-sm"
        >
          <strong>Error:</strong> {submitError || listError || detailError}
        </div>
      )}

      {/* Student/Staff Submission Form */}
      {isStudentStaff && (
        <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-1">
            Submit a New Maintenance Request
          </h2>
          <p className="text-xs text-slate-500 mb-5">
            Your authenticated account ({profile?.email}) is automatically
            recorded as the requester.
          </p>

          <form
            method="post"
            action="/api/v1/requests"
            onSubmit={(e) => void handleSubmitRequest(e)}
            noValidate
            className="space-y-6"
          >
            <fieldset className="space-y-5">
              <legend className="text-sm font-semibold text-slate-800 mb-2">
                1. Issue Summary
              </legend>

              <div>
                <label
                  htmlFor={`${baseId}-title`}
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Request Title <span className="text-rose-600">*</span>
                </label>
                <span
                  id={`${baseId}-title-hint`}
                  className="block text-xs text-slate-500 mb-1.5"
                >
                  Short summary of the problem (up to 200 characters).
                </span>
                <input
                  id={`${baseId}-title`}
                  name="title"
                  type="text"
                  required
                  maxLength={200}
                  value={title}
                  aria-invalid={fieldErrors.title ? "true" : undefined}
                  aria-describedby={
                    fieldErrors.title
                      ? `${baseId}-title-hint ${baseId}-title-error`
                      : `${baseId}-title-hint`
                  }
                  onChange={(e) => {
                    setTitle(e.target.value);
                    if (fieldErrors.title) {
                      setFieldErrors((prev) => ({ ...prev, title: undefined }));
                    }
                  }}
                  onBlur={(e) => {
                    const err = validateTitleField(e.target.value);
                    if (err) {
                      setFieldErrors((prev) => ({ ...prev, title: err }));
                    }
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {fieldErrors.title && (
                  <p
                    id={`${baseId}-title-error`}
                    className="mt-1 text-xs font-medium text-rose-700"
                  >
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor={`${baseId}-description`}
                  className="block text-sm font-medium text-slate-700 mb-1"
                >
                  Problem Description <span className="text-rose-600">*</span>
                </label>
                <span
                  id={`${baseId}-description-hint`}
                  className="block text-xs text-slate-500 mb-1.5"
                >
                  Describe what is broken or needs maintenance so a technician
                  can prepare the appropriate tools.
                </span>
                <textarea
                  id={`${baseId}-description`}
                  name="description"
                  rows={3}
                  required
                  maxLength={2000}
                  value={description}
                  aria-invalid={fieldErrors.description ? "true" : undefined}
                  aria-describedby={
                    fieldErrors.description
                      ? `${baseId}-description-hint ${baseId}-description-error`
                      : `${baseId}-description-hint`
                  }
                  onChange={(e) => {
                    setDescription(e.target.value);
                    if (fieldErrors.description) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        description: undefined
                      }));
                    }
                  }}
                  onBlur={(e) => {
                    const err = validateDescriptionField(e.target.value);
                    if (err) {
                      setFieldErrors((prev) => ({
                        ...prev,
                        description: err
                      }));
                    }
                  }}
                  className="w-full rounded-md border border-slate-300 px-3 py-2 text-base text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                {fieldErrors.description && (
                  <p
                    id={`${baseId}-description-error`}
                    className="mt-1 text-xs font-medium text-rose-700"
                  >
                    {fieldErrors.description}
                  </p>
                )}
              </div>
            </fieldset>

            <fieldset className="space-y-3 pt-4 border-t border-slate-100">
              <legend className="text-sm font-semibold text-slate-800 mb-2">
                2. Category & Campus Location Hierarchy
              </legend>
              <LocationSelector
                value={locationSelection}
                onChange={(nextVal) => {
                  setLocationSelection(nextVal);
                  if (nextVal.campusId && fieldErrors.campusId) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      campusId: undefined
                    }));
                  }
                  if (nextVal.categoryId && fieldErrors.categoryId) {
                    setFieldErrors((prev) => ({
                      ...prev,
                      categoryId: undefined
                    }));
                  }
                }}
                showCategorySelect={true}
              />
              {(fieldErrors.campusId || fieldErrors.categoryId) && (
                <p className="text-xs font-medium text-rose-700">
                  {fieldErrors.campusId || fieldErrors.categoryId}
                </p>
              )}
            </fieldset>

            <div className="pt-2 flex items-center justify-end">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center px-5 py-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50"
              >
                {submitting
                  ? "Submitting Request..."
                  : "Submit Maintenance Request"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filter Controls */}
      <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
        <form
          method="get"
          action="/requests"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setRefreshTick((t) => t + 1);
          }}
        >
          <fieldset className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <legend className="text-sm font-semibold text-slate-900 col-span-full mb-1">
              Filter & Search Requests
            </legend>

            <div>
              <label
                htmlFor={`${baseId}-filter-search`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Keyword Search
              </label>
              <input
                id={`${baseId}-filter-search`}
                name="search"
                type="search"
                value={searchQuery}
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-filter-status`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Status
              </label>
              <select
                id={`${baseId}-filter-status`}
                name="status"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as RequestStatus | "");
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Statuses</option>
                {STATUS_OPTIONS.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-filter-priority`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Priority
              </label>
              <select
                id={`${baseId}-filter-priority`}
                name="priority"
                value={priorityFilter}
                onChange={(e) => {
                  setPriorityFilter(e.target.value as RequestPriority | "");
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Priorities</option>
                {PRIORITY_OPTIONS.map((pr) => (
                  <option key={pr} value={pr}>
                    {pr}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-filter-campus`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Campus
              </label>
              <select
                id={`${baseId}-filter-campus`}
                name="campusId"
                value={campusFilter}
                onChange={(e) => {
                  setCampusFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Campuses</option>
                {campuses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-filter-category`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Category
              </label>
              <select
                id={`${baseId}-filter-category`}
                name="categoryId"
                value={categoryFilter}
                onChange={(e) => {
                  setCategoryFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </div>
          </fieldset>
        </form>

        {/* Requests Table */}
        <div className="overflow-x-auto pt-2">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">
              {isAdmin
                ? "All campus maintenance requests"
                : isTechnician
                ? "Assigned maintenance requests"
                : "Your submitted maintenance requests"}
            </caption>
            <thead className="bg-slate-50">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Title & Category
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Location
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Status
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Priority
                </th>
                {isAdmin && (
                  <th
                    scope="col"
                    className="px-4 py-3 text-left font-semibold text-slate-700"
                  >
                    Reporter
                  </th>
                )}
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Submitted
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-right font-semibold text-slate-700"
                >
                  Action
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {listLoading ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 7 : 6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading maintenance requests...
                  </td>
                </tr>
              ) : requests.length === 0 ? (
                <tr>
                  <td
                    colSpan={isAdmin ? 7 : 6}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No maintenance requests match the current filters.
                  </td>
                </tr>
              ) : (
                requests.map((reqItem) => {
                  const locationPath = [
                    reqItem.campus.name,
                    reqItem.block?.name,
                    reqItem.floor?.name,
                    reqItem.room?.name
                  ]
                    .filter(Boolean)
                    .join(" → ");

                  return (
                    <tr
                      key={reqItem.id}
                      className={`hover:bg-slate-50 ${
                        selectedRequest?.id === reqItem.id
                          ? "bg-indigo-50/60"
                          : ""
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {reqItem.title}
                        </div>
                        <div className="text-xs text-slate-500">
                          {reqItem.category.name}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        <div>{locationPath}</div>
                        {reqItem.additionalLocationDetails && (
                          <div className="text-slate-500 mt-0.5">
                            {reqItem.additionalLocationDetails}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClass(
                            reqItem.status
                          )}`}
                        >
                          {reqItem.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-slate-700">
                        {reqItem.priority ?? "Unset"}
                      </td>
                      {isAdmin && (
                        <td className="px-4 py-3 text-xs text-slate-700">
                          {reqItem.requester ? (
                            <div>
                              <div className="font-medium text-slate-900">
                                {reqItem.requester.displayName}
                              </div>
                              <div className="text-slate-500">
                                {reqItem.requester.email}
                              </div>
                            </div>
                          ) : (
                            "—"
                          )}
                        </td>
                      )}
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(reqItem.createdAt).toLocaleString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleInspectRequest(reqItem.id)}
                          className="inline-flex items-center px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
                        >
                          Inspect
                          <span className="sr-only"> {reqItem.title}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
          <div>
            Showing page <strong>{meta.page}</strong> of{" "}
            <strong>{meta.totalPages}</strong> ({meta.total} total request
            {meta.total === 1 ? "" : "s"})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || listLoading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 font-medium"
            >
              Previous Page
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages || listLoading}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 font-medium"
            >
              Next Page
            </button>
          </div>
        </div>
      </section>

      {/* Request Detail & History Inspector */}
      {selectedRequest && (
        <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedRequest.title}
                </h2>
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${getStatusBadgeClass(
                    selectedRequest.status
                  )}`}
                >
                  {selectedRequest.status}
                </span>
                {selectedRequest.priority && (
                  <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800">
                    Priority: {selectedRequest.priority}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Request ID: <code>{selectedRequest.id}</code>
              </p>
            </div>

            {canCancelSelected ? (
              <button
                type="button"
                onClick={openCancelDialog}
                className="inline-flex items-center px-3.5 py-2 rounded-md border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold"
              >
                Cancel Request
              </button>
            ) : (
              isStudentStaff && (
                <span className="text-xs text-slate-500 bg-slate-100 px-3 py-1.5 rounded-md">
                  Cancellation unavailable in{" "}
                  <strong>{selectedRequest.status}</strong> status
                </span>
              )
            )}
          </div>

          {detailLoading ? (
            <p className="text-sm text-slate-500">Loading details...</p>
          ) : (
            <div className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 text-sm">
                <div className="space-y-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase text-slate-400">
                      Description
                    </h3>
                    <p className="text-slate-800 mt-1 whitespace-pre-wrap">
                      {selectedRequest.description}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase text-slate-400">
                      Category &amp; Priority
                    </h3>
                    <p className="text-slate-800 mt-1">
                      <strong>Category:</strong> {selectedRequest.category.name}{" "}
                      | <strong>Priority:</strong>{" "}
                      {selectedRequest.priority ?? "Not assigned yet"}
                    </p>
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase text-slate-400">
                      Location Hierarchy
                    </h3>
                    <p className="text-slate-800 mt-1">
                      {[
                        selectedRequest.campus.name,
                        selectedRequest.block?.name,
                        selectedRequest.floor?.name,
                        selectedRequest.room?.name
                      ]
                        .filter(Boolean)
                        .join(" → ")}
                    </p>
                    {selectedRequest.additionalLocationDetails && (
                      <p className="text-xs text-slate-600 mt-1">
                        Additional details:{" "}
                        {selectedRequest.additionalLocationDetails}
                      </p>
                    )}
                  </div>

                  <div>
                    <h3 className="text-xs font-semibold uppercase text-slate-400">
                      Assigned Technician
                    </h3>
                    <p className="text-slate-800 mt-1">
                      {selectedRequest.assignedTechnician
                        ? selectedRequest.assignedTechnician.displayName
                        : "Not assigned yet"}
                    </p>
                  </div>

                  {selectedRequest.resolutionNotes && (
                    <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200">
                      <h3 className="text-xs font-semibold uppercase text-emerald-800">
                        Resolution Notes
                      </h3>
                      <p className="text-emerald-950 text-xs mt-1 whitespace-pre-wrap">
                        {selectedRequest.resolutionNotes}
                      </p>
                      {selectedRequest.resolvedAt && (
                        <p className="text-emerald-700 text-xs mt-1">
                          Resolved at:{" "}
                          {new Date(
                            selectedRequest.resolvedAt
                          ).toLocaleString()}
                        </p>
                      )}
                      {selectedRequest.closedAt && (
                        <p className="text-slate-600 text-xs mt-0.5">
                          Closed at:{" "}
                          {new Date(selectedRequest.closedAt).toLocaleString()}
                        </p>
                      )}
                    </div>
                  )}

                  {isAdmin && selectedRequest.requester && (
                    <div>
                      <h3 className="text-xs font-semibold uppercase text-slate-400">
                        Reporter Identity (Admin Only)
                      </h3>
                      <p className="text-slate-800 mt-1">
                        {selectedRequest.requester.displayName} (
                        {selectedRequest.requester.email})
                      </p>
                    </div>
                  )}
                </div>

                <div className="space-y-5">
                  <div className="space-y-3">
                    <h3 className="text-xs font-semibold uppercase text-slate-400">
                      Status History ({selectedRequest.statusHistories.length})
                    </h3>
                    <ol className="space-y-2 border-l-2 border-indigo-200 pl-4">
                      {selectedRequest.statusHistories.map((hist) => (
                        <li key={hist.id} className="text-xs text-slate-700">
                          <div className="font-semibold text-slate-900">
                            {hist.previousStatus
                              ? `${hist.previousStatus} → ${hist.newStatus}`
                              : `Initial: ${hist.newStatus}`}
                          </div>
                          {hist.note && (
                            <div className="text-slate-600">{hist.note}</div>
                          )}
                          {isAdmin && hist.actor && (
                            <div className="text-slate-500">
                              By: {hist.actor.displayName} ({hist.actor.role})
                            </div>
                          )}
                          <div className="text-slate-400">
                            {new Date(hist.createdAt).toLocaleString()}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>

                  {selectedRequest.assignmentHistories &&
                    selectedRequest.assignmentHistories.length > 0 && (
                      <div className="space-y-3">
                        <h3 className="text-xs font-semibold uppercase text-slate-400">
                          Assignment History (
                          {selectedRequest.assignmentHistories.length})
                        </h3>
                        <ol className="space-y-2 border-l-2 border-purple-200 pl-4">
                          {selectedRequest.assignmentHistories.map((assign) => (
                            <li
                              key={assign.id}
                              className="text-xs text-slate-700"
                            >
                              <div className="font-semibold text-slate-900">
                                {assign.previousTechnician
                                  ? `${assign.previousTechnician.displayName} → ${
                                      assign.newTechnician?.displayName ??
                                      "Unassigned"
                                    }`
                                  : `Assigned to ${
                                      assign.newTechnician?.displayName ??
                                      "Technician"
                                    }`}
                              </div>
                              {isAdmin && assign.actor && (
                                <div className="text-slate-500">
                                  Assigned by: {assign.actor.displayName}
                                </div>
                              )}
                              <div className="text-slate-400">
                                {new Date(assign.createdAt).toLocaleString()}
                              </div>
                            </li>
                          ))}
                        </ol>
                      </div>
                    )}
                </div>
              </div>

              {/* Role-Specific Workflow Controls */}
              {isAdmin && (
                <AdminRequestWorkflowPanel
                  key={`${selectedRequest.id}-${selectedRequest.status}-${
                    selectedRequest.priority ?? "none"
                  }-${selectedRequest.assignedTechnicianId ?? "none"}-${
                    activeTechnicians.length
                  }`}
                  request={selectedRequest}
                  activeTechnicians={activeTechnicians}
                  techniciansLoading={techniciansLoading}
                  onRequestUpdated={handleWorkflowUpdated}
                />
              )}

              {isTechnician && (
                <TechnicianWorkflowPanel
                  key={`${selectedRequest.id}-${selectedRequest.status}`}
                  request={selectedRequest}
                  onRequestUpdated={handleWorkflowUpdated}
                />
              )}
            </div>
          )}
        </section>
      )}

      {/* Native <dialog> for Cancellation Confirmation */}
      <dialog
        ref={cancelDialogRef}
        aria-labelledby={`${baseId}-cancel-dialog-title`}
        className="rounded-lg border border-slate-200 p-6 shadow-xl max-w-md w-full backdrop:bg-slate-900/40"
      >
        <h2
          id={`${baseId}-cancel-dialog-title`}
          className="text-lg font-bold text-slate-900"
        >
          Confirm Request Cancellation
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          Are you sure you want to cancel{" "}
          <strong>{selectedRequest?.title}</strong>? Once cancelled, this
          request will not be processed.
        </p>

        {cancelError && (
          <div
            role="alert"
            className="mt-3 p-3 rounded bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            {cancelError}
          </div>
        )}

        <form
          method="post"
          onSubmit={(e) => void handleConfirmCancel(e)}
          className="mt-4 space-y-4"
        >
          <div>
            <label
              htmlFor={`${baseId}-cancel-note`}
              className="block text-xs font-medium text-slate-700 mb-1"
            >
              Cancellation Note (Optional)
            </label>
            <textarea
              id={`${baseId}-cancel-note`}
              name="note"
              rows={2}
              maxLength={500}
              value={cancelNote}
              onChange={(e) => setCancelNote(e.target.value)}
              className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeCancelDialog}
              disabled={cancelling}
              className="px-3.5 py-2 rounded border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700"
            >
              Keep Request
            </button>
            <button
              type="submit"
              disabled={cancelling}
              className="px-4 py-2 rounded bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
            >
              {cancelling ? "Cancelling..." : "Confirm Cancellation"}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};
