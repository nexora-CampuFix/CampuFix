import React, { useEffect, useId, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../features/auth/AuthContext";
import {
  createTechnicianInvitation,
  fetchUsers,
  updateUserAccountStatus
} from "../lib/api";
import type {
  AccountStatus,
  CreateInvitationResponseData,
  UserProfile,
  UserRole
} from "../types/auth";
import type { PaginationMeta } from "../types/maintenance-request";

export const AdminUsersPage: React.FC = () => {
  const { profile } = useAuth();
  const baseId = useId();
  const isAdmin = profile?.role === "ADMIN";

  // Technician invitation form state
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteEmailError, setInviteEmailError] = useState<string | undefined>(
    undefined
  );
  const [inviting, setInviting] = useState(false);
  const [inviteResult, setInviteResult] =
    useState<CreateInvitationResponseData | null>(null);
  const [inviteError, setInviteError] = useState<string | null>(null);

  // User list & filter state
  const [roleFilter, setRoleFilter] = useState<UserRole | "">("");
  const [statusFilter, setStatusFilter] = useState<AccountStatus | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [refreshTick, setRefreshTick] = useState(0);

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [meta, setMeta] = useState<PaginationMeta>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1
  });
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);
  const [statusActionBusyId, setStatusActionBusyId] = useState<string | null>(
    null
  );
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!isAdmin) return;
    let ignore = false;

    async function loadDirectory() {
      setLoadingUsers(true);
      setUsersError(null);
      try {
        const res = await fetchUsers({
          role: roleFilter || undefined,
          accountStatus: statusFilter || undefined,
          search: searchQuery || undefined,
          page,
          limit: 20
        });
        if (!ignore) {
          setUsers(res.users);
          setMeta(res.meta);
        }
      } catch (err: unknown) {
        if (!ignore) {
          setUsersError(
            err instanceof Error ? err.message : "Failed to load user accounts"
          );
        }
      } finally {
        if (!ignore) {
          setLoadingUsers(false);
        }
      }
    }

    void loadDirectory();

    return () => {
      ignore = true;
    };
  }, [isAdmin, roleFilter, statusFilter, searchQuery, page, refreshTick]);

  const validateEmailField = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (!trimmed) {
      return "Please enter the technician's email address.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return "Please enter a valid email address.";
    }
    return undefined;
  };

  const handleInviteTechnician = async (
    e: React.FormEvent<HTMLFormElement>
  ) => {
    e.preventDefault();
    setInviteError(null);
    setInviteResult(null);

    const err = validateEmailField(inviteEmail);
    if (err) {
      setInviteEmailError(err);
      return;
    }
    setInviteEmailError(undefined);
    setInviting(true);

    try {
      const res = await createTechnicianInvitation(inviteEmail.trim());
      setInviteEmail("");
      setInviteResult(res);
    } catch (err: unknown) {
      setInviteError(
        err instanceof Error
          ? err.message
          : "Failed to create technician invitation"
      );
    } finally {
      setInviting(false);
    }
  };

  const handleToggleAccountStatus = async (user: UserProfile) => {
    const nextStatus: AccountStatus =
      user.accountStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setStatusActionBusyId(user.id);
    setUsersError(null);
    setStatusFeedback(null);
    try {
      const updated = await updateUserAccountStatus(user.id, nextStatus);
      setStatusFeedback(
        `Account ${updated.email} (${updated.role}) set to ${updated.accountStatus}.`
      );
      setRefreshTick((t) => t + 1);
    } catch (err: unknown) {
      setUsersError(
        err instanceof Error ? err.message : "Failed to update account status"
      );
    } finally {
      setStatusActionBusyId(null);
    }
  };

  if (!isAdmin) {
    return (
      <div className="max-w-3xl mx-auto bg-white p-6 rounded-lg border border-rose-200 shadow-sm space-y-3">
        <h1 className="text-xl font-bold text-rose-900">
          Administrator Access Required
        </h1>
        <p className="text-sm text-slate-600">
          Your current role is <strong>{profile?.role}</strong>. User and
          technician management is restricted to <strong>ADMIN</strong>{" "}
          accounts and enforced by backend authorization.
        </p>
        <Link
          to="/requests"
          className="inline-flex items-center px-4 py-2 rounded-md bg-indigo-600 text-white text-xs font-semibold"
        >
          Return to Maintenance Requests
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Users &amp; Technician Invitations
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Invite new technicians via single-use invitation tokens and manage
          user account status.
        </p>
      </div>

      {/* Invite Technician Card */}
      <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Invite a New Technician
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Technicians are created strictly via administrator invitations (
            <code className="bg-slate-100 px-1 py-0.5 rounded">
              POST /api/v1/admin/invitations
            </code>
            ).
          </p>
        </div>

        <form
          method="post"
          action="/api/v1/admin/invitations"
          onSubmit={(e) => void handleInviteTechnician(e)}
          noValidate
          className="space-y-4 max-w-lg"
        >
          <div>
            <label
              htmlFor={`${baseId}-invite-email`}
              className="block text-sm font-medium text-slate-700 mb-1"
            >
              Technician Email Address <span className="text-rose-600">*</span>
            </label>
            <span
              id={`${baseId}-invite-email-hint`}
              className="block text-xs text-slate-500 mb-1.5"
            >
              Generates a single-use TECHNICIAN invitation link.
            </span>
            <input
              id={`${baseId}-invite-email`}
              name="email"
              type="email"
              required
              autoComplete="email"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={inviteEmail}
              aria-invalid={inviteEmailError ? "true" : undefined}
              aria-describedby={
                inviteEmailError
                  ? `${baseId}-invite-email-hint ${baseId}-invite-email-error`
                  : `${baseId}-invite-email-hint`
              }
              onChange={(e) => {
                setInviteEmail(e.target.value);
                if (inviteEmailError) setInviteEmailError(undefined);
              }}
              onBlur={(e) => {
                const err = validateEmailField(e.target.value);
                if (err) setInviteEmailError(err);
              }}
              className="w-full min-h-12 px-3 py-2 text-base rounded-md border border-slate-300 text-slate-900"
            />
            {inviteEmailError && (
              <p
                id={`${baseId}-invite-email-error`}
                className="mt-1 text-xs font-medium text-rose-700"
              >
                {inviteEmailError}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={inviting}
            className="min-h-12 px-5 py-2.5 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {inviting ? "Creating Invitation..." : "Send Technician Invitation"}
          </button>
        </form>

        <div role="status" aria-live="polite">
          {inviteResult && (
            <div className="p-4 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs space-y-2">
              <div className="font-semibold">
                Invitation Created for {inviteResult.invitation.email} (Role:{" "}
                {inviteResult.invitation.role})
              </div>
              <div>
                Email Delivery Status:{" "}
                <strong>{inviteResult.emailDelivery}</strong> | Expires:{" "}
                {new Date(inviteResult.invitation.expiresAt).toLocaleString()}
              </div>
              {inviteResult.inviteUrl && (
                <div className="p-2.5 rounded bg-white border border-emerald-200 break-all">
                  <span className="font-semibold block mb-1">
                    Development / Manual Sharing Link:
                  </span>
                  <code className="text-emerald-800">
                    {inviteResult.inviteUrl}
                  </code>
                </div>
              )}
            </div>
          )}
        </div>

        {inviteError && (
          <div
            role="alert"
            className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            {inviteError}
          </div>
        )}
      </section>

      {/* Users Directory Card */}
      <section className="bg-white p-6 rounded-lg border border-slate-200 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              CampuFix User Directory
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Filter by application role or status and manage account
              activation.
            </p>
          </div>
        </div>

        <div role="status" aria-live="polite">
          {statusFeedback && (
            <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
              {statusFeedback}
            </div>
          )}
        </div>

        {usersError && (
          <div
            role="alert"
            className="p-3 rounded-md bg-rose-50 border border-rose-200 text-rose-700 text-xs"
          >
            {usersError}
          </div>
        )}

        <form
          method="get"
          action="/admin/users"
          onSubmit={(e) => {
            e.preventDefault();
            setPage(1);
            setRefreshTick((t) => t + 1);
          }}
        >
          <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <legend className="sr-only">Filter user accounts</legend>
            <div>
              <label
                htmlFor={`${baseId}-user-search`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Search Name or Email
              </label>
              <input
                id={`${baseId}-user-search`}
                name="search"
                type="search"
                autoCorrect="off"
                autoCapitalize="off"
                spellCheck={false}
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900"
              />
            </div>

            <div>
              <label
                htmlFor={`${baseId}-user-role`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Role
              </label>
              <select
                id={`${baseId}-user-role`}
                name="role"
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as UserRole | "");
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Roles</option>
                <option value="STUDENT">STUDENT</option>
                <option value="STAFF">STAFF</option>
                <option value="TECHNICIAN">TECHNICIAN</option>
                <option value="ADMIN">ADMIN</option>
              </select>
            </div>

            <div>
              <label
                htmlFor={`${baseId}-user-status`}
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Account Status
              </label>
              <select
                id={`${baseId}-user-status`}
                name="accountStatus"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as AccountStatus | "");
                  setPage(1);
                }}
                className="w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-900 bg-white"
              >
                <option value="">All Statuses</option>
                <option value="ACTIVE">ACTIVE</option>
                <option value="SUSPENDED">SUSPENDED</option>
              </select>
            </div>
          </fieldset>
        </form>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <caption className="sr-only">CampuFix user accounts</caption>
            <thead className="bg-slate-50">
              <tr>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Display Name &amp; Email
                </th>
                <th
                  scope="col"
                  className="px-4 py-3 text-left font-semibold text-slate-700"
                >
                  Role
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
                  Created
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
              {loadingUsers ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    Loading user accounts...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-slate-500"
                  >
                    No user accounts match the current filters.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u.id === profile?.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-50">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900">
                          {u.displayName}
                        </div>
                        <div className="text-xs text-slate-500">{u.email}</div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-indigo-100 text-indigo-800">
                          {u.role}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                            u.accountStatus === "ACTIVE"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-rose-100 text-rose-800"
                          }`}
                        >
                          {u.accountStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {new Date(u.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right">
                        {isSelf ? (
                          <span className="text-xs text-slate-400">
                            Current Admin
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={statusActionBusyId === u.id}
                            onClick={() => void handleToggleAccountStatus(u)}
                            className={`px-3 py-1.5 rounded text-xs font-semibold ${
                              u.accountStatus === "ACTIVE"
                                ? "bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100"
                                : "bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100"
                            }`}
                          >
                            {statusActionBusyId === u.id
                              ? "Updating..."
                              : u.accountStatus === "ACTIVE"
                              ? "Suspend"
                              : "Activate"}
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-600">
          <div>
            Showing page <strong>{meta.page}</strong> of{" "}
            <strong>{meta.totalPages}</strong> ({meta.total} total user
            {meta.total === 1 ? "" : "s"})
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loadingUsers}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 font-medium"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= meta.totalPages || loadingUsers}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-50 font-medium"
            >
              Next
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};
