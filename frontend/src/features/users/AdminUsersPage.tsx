import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { DataTable, type DataTableColumn } from "../../components/ui/DataTable";
import { Dialog } from "../../components/ui/Dialog";
import { TextInput } from "../../components/ui/TextInput";
import { useAuth } from "../auth/AuthContext";
import { useLanguage, type TranslationKey } from "../../lib/LanguageContext";
import {
  AdminUsersApiError,
  createAdminInvitation,
  listAdminUsers,
  updateManagedUserStatus,
  type InvitationResult,
  type ManagedAccountStatus,
  type ManagedUser,
} from "./api/adminUsersApi";

const PAGE_SIZE = 25;
const roleTranslationKeys: Record<ManagedUser["role"], TranslationKey> = {
  STUDENT: "role.student",
  STAFF: "role.staff",
  ADMIN: "role.admin",
  TECHNICIAN: "role.technician",
};
const invitationStatusTranslationKeys: Record<InvitationResult["invitation"]["status"], TranslationKey> = {
  PENDING: "adminUsers.invitationStatus.pending",
  ACCEPTED: "adminUsers.invitationStatus.accepted",
  REVOKED: "adminUsers.invitationStatus.revoked",
};
const dateFormatters: Record<"en" | "tr", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", { dateStyle: "medium" }),
  tr: new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium" }),
};

interface StatusAction {
  user: ManagedUser;
  accountStatus: ManagedAccountStatus;
}

function formatDate(value: string, language: "en" | "tr"): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatters[language].format(date);
}

export function AdminUsersPage() {
  const { getAccessToken, profile } = useAuth();
  const { language, t } = useLanguage();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [meta, setMeta] = useState({ page: 1, limit: PAGE_SIZE, total: 0, totalPages: 1 });
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<ManagedUser["role"] | "">("");
  const [statusFilter, setStatusFilter] = useState<ManagedAccountStatus | "">("");
  const [retryKey, setRetryKey] = useState(0);
  const [loadedQueryKey, setLoadedQueryKey] = useState("");
  const [queryError, setQueryError] = useState<{ key: string; error: unknown } | null>(null);
  const [inviteDialogOpen, setInviteDialogOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "TECHNICIAN">("TECHNICIAN");
  const [inviteError, setInviteError] = useState("");
  const [inviteUnauthorized, setInviteUnauthorized] = useState(false);
  const [inviteEmailError, setInviteEmailError] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const [invitationResult, setInvitationResult] = useState<InvitationResult | null>(null);
  const [copyResult, setCopyResult] = useState<"copied" | "failed" | "">("");
  const [statusAction, setStatusAction] = useState<StatusAction | null>(null);
  const [statusActionError, setStatusActionError] = useState("");
  const [statusActionUnauthorized, setStatusActionUnauthorized] = useState(false);
  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const statusActionLock = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const searchPending = searchInput.trim() !== search;
  const queryKey = JSON.stringify({ page, search, roleFilter, statusFilter, retryKey });
  useEffect(() => {
    const controller = new AbortController();
    if (searchPending) return () => controller.abort();
    void getAccessToken()
      .then((accessToken) => listAdminUsers(accessToken, {
        page,
        limit: PAGE_SIZE,
        ...(search ? { search } : {}),
        ...(roleFilter ? { role: roleFilter } : {}),
        ...(statusFilter ? { accountStatus: statusFilter } : {}),
      }, controller.signal))
      .then((result) => {
        if (controller.signal.aborted) return;
        setUsers(result.users);
        setMeta(result.meta);
        if (result.meta.totalPages > 0 && page > result.meta.totalPages) setPage(result.meta.totalPages);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && !(error instanceof DOMException && error.name === "AbortError")) {
          setQueryError({ key: queryKey, error });
        }
      })
      .finally(() => { if (!controller.signal.aborted) setLoadedQueryKey(queryKey); });
    return () => controller.abort();
  }, [getAccessToken, page, queryKey, retryKey, roleFilter, search, searchPending, statusFilter]);

  const isLoading = searchPending || loadedQueryKey !== queryKey;
  const error = queryError?.key === queryKey ? queryError.error : null;
  const isUnauthorized = (caught: unknown) =>
    caught instanceof AdminUsersApiError && caught.status === 401 ||
    caught instanceof Error && /session.*expired|sign in again|could not be refreshed/i.test(caught.message);

  function getApiFailureMessage(caught: unknown): string {
    if (caught instanceof AdminUsersApiError) {
      if (caught.code === "CANNOT_SUSPEND_SELF") return t("adminUsers.cannotSuspendSelf");
      if (caught.code === "LAST_ADMIN_REQUIRED") return t("adminUsers.lastAdminRequired");
      if (caught.code === "EMAIL_ALREADY_EXISTS") return t("adminUsers.emailAlreadyExists");
      if (caught.status === 401) return t("adminUsers.sessionExpired");
      if (caught.status === 403) return t("adminUsers.forbidden");
      if (caught.status === 404) return t("adminUsers.userNotFound");
      if (caught.status === 409) return t("adminUsers.conflict");
    }
    return caught instanceof Error && caught.message ? caught.message : t("adminUsers.genericError");
  }

  const rows = useMemo(() => users.map((user) => ({
    user,
    created: formatDate(user.createdAt, language),
  })), [users, language]);
  const columns = useMemo<DataTableColumn<(typeof rows)[number]>[]>(() => [
    {
      key: "account",
      header: t("adminUsers.account"),
      className: "requests-row__request",
      render: ({ user }) => <div className="admin-users__identity"><strong>{user.displayName}</strong><span>{user.email}</span></div>,
    },
    { key: "role", header: t("profile.role"), render: ({ user }) => t(roleTranslationKeys[user.role]) },
    {
      key: "status",
      header: t("adminUsers.accountStatus"),
      render: ({ user }) => <span className={`account-status account-status--${user.accountStatus.toLowerCase()}`}>{t(`adminUsers.status.${user.accountStatus.toLowerCase()}` as "adminUsers.status.active" | "adminUsers.status.suspended")}</span>,
    },
    { key: "created", header: t("adminUsers.created"), render: ({ user, created }) => <time dateTime={user.createdAt}>{created}</time> },
  ], [t]);

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setRoleFilter("");
    setStatusFilter("");
    setPage(1);
  }

  async function handleCreateInvitation() {
    const email = inviteEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setInviteEmailError(t("adminUsers.emailInvalid"));
      return;
    }
    if (isInviting) return;
    setInviteEmailError("");
    setInviteError("");
    setInviteUnauthorized(false);
    setIsInviting(true);
    try {
      const result = await createAdminInvitation(await getAccessToken(), email, inviteRole);
      setInvitationResult(result);
      setCopyResult("");
      setInviteDialogOpen(false);
      setInviteEmail("");
      setRetryKey((current) => current + 1);
    } catch (caught: unknown) {
      setInviteError(getApiFailureMessage(caught));
      setInviteUnauthorized(isUnauthorized(caught));
    } finally {
      setIsInviting(false);
    }
  }

  async function handleCopyInviteUrl() {
    if (!invitationResult?.inviteUrl) return;
    try {
      await navigator.clipboard.writeText(invitationResult.inviteUrl);
      setCopyResult("copied");
    } catch {
      setCopyResult("failed");
    }
  }

  async function handleConfirmStatusChange() {
    if (!statusAction || statusActionLock.current || isUpdatingStatus) return;
    statusActionLock.current = true;
    setIsUpdatingStatus(true);
    setStatusActionError("");
    try {
      const updatedUser = await updateManagedUserStatus(
        await getAccessToken(),
        statusAction.user.id,
        statusAction.accountStatus,
      );
      setUsers((current) => current.map((user) => user.id === updatedUser.id ? updatedUser : user));
      setStatusAction(null);
      setRetryKey((current) => current + 1);
    } catch (caught: unknown) {
      setStatusActionError(getApiFailureMessage(caught));
      setStatusActionUnauthorized(isUnauthorized(caught));
      if (caught instanceof AdminUsersApiError && [404, 409].includes(caught.status ?? 0)) {
        setRetryKey((current) => current + 1);
      }
    } finally {
      statusActionLock.current = false;
      setIsUpdatingStatus(false);
    }
  }

  const hasFilters = Boolean(searchInput.trim() || roleFilter || statusFilter);
  const unauthorized = isUnauthorized(error);

  return (
    <section className="requests-panel admin-users" aria-labelledby="admin-users-title">
      <header className="requests-heading admin-users__heading">
        <div>
          <p className="requests-heading__eyebrow">{t("adminUsers.eyebrow")}</p>
          <h1 id="admin-users-title">{t("adminUsers.title")}</h1>
          <p className="admin-users__subtitle">{t("adminUsers.subtitle")}</p>
          <p className="requests-total" role="status">{t("adminUsers.total", { count: meta.total })}</p>
        </div>
        <div className="admin-users__heading-actions">
          <Button variant="secondary" className="admin-users__refresh-button" type="button" loading={isLoading} loadingLabel={t("adminUsers.refreshing")} onClick={() => setRetryKey((current) => current + 1)}>
            {isLoading ? t("adminUsers.refreshing") : t("adminUsers.refresh")}
          </Button>
          <Button variant="primary" type="button" onClick={() => { setInviteError(""); setInviteUnauthorized(false); setInviteEmailError(""); setInviteDialogOpen(true); }}>
            {t("adminUsers.invite")}
          </Button>
        </div>
      </header>

      <div className="admin-users__filters">
        <TextInput
          id="admin-users-search"
          label={t("adminUsers.search")}
          value={searchInput}
          placeholder={t("adminUsers.searchPlaceholder")}
          onChange={(event) => { setSearchInput(event.target.value); setPage(1); }}
        />
        <div className="form-field">
          <label htmlFor="admin-users-role-filter">{t("profile.role")}</label>
          <select id="admin-users-role-filter" value={roleFilter} onChange={(event) => { setRoleFilter(event.target.value as ManagedUser["role"] | ""); setPage(1); }}>
            <option value="">{t("adminUsers.allRoles")}</option>
            {(["STUDENT", "STAFF", "ADMIN", "TECHNICIAN"] as const).map((role) => <option value={role} key={role}>{t(roleTranslationKeys[role])}</option>)}
          </select>
        </div>
        <div className="form-field">
          <label htmlFor="admin-users-status-filter">{t("adminUsers.accountStatus")}</label>
          <select id="admin-users-status-filter" value={statusFilter} onChange={(event) => { setStatusFilter(event.target.value as ManagedAccountStatus | ""); setPage(1); }}>
            <option value="">{t("adminUsers.allStatuses")}</option>
            <option value="ACTIVE">{t("adminUsers.status.active")}</option>
            <option value="SUSPENDED">{t("adminUsers.status.suspended")}</option>
          </select>
        </div>
        <Button variant="outline" type="button" disabled={!hasFilters} onClick={clearFilters}>{t("adminUsers.clearFilters")}</Button>
      </div>

      {invitationResult && (
        <section className="admin-users__invitation-result" role="status" aria-labelledby="admin-invitation-result-title">
          <h2 id="admin-invitation-result-title">{t("adminUsers.invitationCreated")}</h2>
          <p>{t("adminUsers.invitationSummary", { email: invitationResult.invitation.email, role: t(roleTranslationKeys[invitationResult.invitation.role]) })}</p>
          <p>{t(`adminUsers.delivery.${invitationResult.emailDelivery.toLowerCase()}` as "adminUsers.delivery.sent" | "adminUsers.delivery.failed" | "adminUsers.delivery.not_configured")}</p>
          <p>{t("adminUsers.invitationPending", { status: t(invitationStatusTranslationKeys[invitationResult.invitation.status]) })} <time dateTime={invitationResult.invitation.expiresAt}>{t("adminUsers.expiresAt", { date: formatDate(invitationResult.invitation.expiresAt, language) })}</time></p>
          <p>{t("adminUsers.invitationNextStep")}</p>
          <p>{t("adminUsers.notAnAccountYet")}</p>
          {invitationResult.inviteUrl && (
            <div className="admin-users__invite-url">
              <code>{invitationResult.inviteUrl}</code>
              <Button variant="outline" type="button" onClick={() => void handleCopyInviteUrl()}>{t("adminUsers.copyInvite")}</Button>
              {copyResult && <span role="status">{t(copyResult === "copied" ? "adminUsers.copySuccess" : "adminUsers.copyError")}</span>}
            </div>
          )}
          <Button variant="outline" type="button" onClick={() => setInvitationResult(null)}>{t("adminUsers.dismiss")}</Button>
        </section>
      )}

      {error ? (
        <div className="requests-state requests-state--error" role="alert">
          <h2>{t("adminUsers.loadErrorTitle")}</h2>
          <p>{error instanceof Error ? error.message : t("adminUsers.loadError")}</p>
          {unauthorized ? <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link> : <Button variant="secondary" type="button" onClick={() => setRetryKey((current) => current + 1)}>{t("adminUsers.retry")}</Button>}
        </div>
      ) : (
        <DataTable
          ariaLabel={t("adminUsers.tableLabel")}
          columns={columns}
          rows={rows}
          getRowKey={({ user }) => user.id}
          emptyMessage={t(hasFilters ? "adminUsers.noMatches" : "adminUsers.empty")}
          loadingMessage={t("adminUsers.loading")}
          loading={isLoading}
          actionsHeader={t("adminUsers.actions")}
          gridTemplateColumns="minmax(190px,1.5fr) minmax(115px,.8fr) minmax(125px,.9fr) minmax(130px,.9fr) minmax(145px,1fr)"
          renderRowActions={({ user }) => (
            user.id === profile?.id && user.role === "ADMIN" && user.accountStatus === "ACTIVE" ? (
              <span className="admin-users__self-note">{t("adminUsers.selfAccount")}</span>
            ) : (
              <Button
                variant={user.accountStatus === "ACTIVE" ? "danger" : "outline"}
                size="small"
                type="button"
              onClick={() => { setStatusActionError(""); setStatusActionUnauthorized(false); setStatusAction({ user, accountStatus: user.accountStatus === "ACTIVE" ? "SUSPENDED" : "ACTIVE" }); }}
              >
                {user.accountStatus === "ACTIVE" ? t("adminUsers.suspend") : t("adminUsers.activate")}
              </Button>
            )
          )}
        />
      )}

      {!error && meta.total > 0 && (
        <nav className="admin-users__pagination" aria-label={t("adminUsers.pagination")}>
          <Button variant="outline" type="button" disabled={isLoading || page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}>{t("requests.previous")}</Button>
          <span>{t("adminQueue.pageSummary", { page: meta.page, pages: meta.totalPages, total: meta.total })}</span>
          <Button variant="outline" type="button" disabled={isLoading || page >= meta.totalPages} onClick={() => setPage((current) => current + 1)}>{t("requests.next")}</Button>
        </nav>
      )}

      <Dialog
        open={inviteDialogOpen}
        title={t("adminUsers.inviteTitle")}
        closeLabel={t("dialog.close")}
        onOpenChange={(open) => { if (!open && !isInviting) setInviteDialogOpen(false); }}
        dismissible={!isInviting}
        actions={(
          <>
            <Button variant="outline" type="button" disabled={isInviting} onClick={() => setInviteDialogOpen(false)}>{t("adminUsers.cancel")}</Button>
            <Button variant="primary" type="submit" form="admin-user-invitation-form" loading={isInviting} loadingLabel={t("adminUsers.creatingInvitation")}>
              {isInviting ? t("adminUsers.creatingInvitation") : t("adminUsers.sendInvitation")}
            </Button>
          </>
        )}
      >
        <form id="admin-user-invitation-form" onSubmit={(event) => { event.preventDefault(); void handleCreateInvitation(); }} noValidate>
          <TextInput id="admin-invite-email" type="email" label={t("adminUsers.email")} required autoComplete="email" value={inviteEmail} disabled={isInviting} error={inviteEmailError || undefined} onChange={(event) => { setInviteEmail(event.target.value); setInviteEmailError(""); setInviteError(""); }} />
          <div className="form-field">
            <label htmlFor="admin-invite-role">{t("adminUsers.inviteRole")}</label>
            <select id="admin-invite-role" value={inviteRole} disabled={isInviting} onChange={(event) => setInviteRole(event.target.value as "ADMIN" | "TECHNICIAN")}>
              <option value="ADMIN">{t("role.admin")}</option>
              <option value="TECHNICIAN">{t("role.technician")}</option>
            </select>
          </div>
          <p className="admin-users__invite-help">{t("adminUsers.inviteHelp")}</p>
          {inviteError && <p className="form-error" role="alert">{inviteError}{inviteUnauthorized && <> <Link to="/login">{t("route.returnToSignIn")}</Link></>}</p>}
        </form>
      </Dialog>

      <Dialog
        open={statusAction !== null}
        title={statusAction?.accountStatus === "SUSPENDED" ? t("adminUsers.confirmSuspendTitle") : t("adminUsers.confirmActivateTitle")}
        closeLabel={t("dialog.close")}
        onOpenChange={(open) => { if (!open && !isUpdatingStatus) setStatusAction(null); }}
        dismissible={!isUpdatingStatus}
        actions={(
          <>
            <Button variant="outline" type="button" disabled={isUpdatingStatus} onClick={() => setStatusAction(null)}>{t("adminUsers.cancel")}</Button>
            <Button variant={statusAction?.accountStatus === "SUSPENDED" ? "danger" : "primary"} type="button" loading={isUpdatingStatus} loadingLabel={t("adminUsers.updatingStatus")} onClick={() => void handleConfirmStatusChange()}>
              {isUpdatingStatus ? t("adminUsers.updatingStatus") : statusAction?.accountStatus === "SUSPENDED" ? t("adminUsers.confirmSuspend") : t("adminUsers.confirmActivate")}
            </Button>
          </>
        )}
      >
        {statusAction && <p>{t(statusAction.accountStatus === "SUSPENDED" ? "adminUsers.confirmSuspend" : "adminUsers.confirmActivate")} <strong>{statusAction.user.displayName}</strong> ({statusAction.user.email})</p>}
        {statusActionError && <p className="form-error" role="alert">{statusActionError}{statusActionUnauthorized && <> <Link to="/login">{t("route.returnToSignIn")}</Link></>}</p>}
      </Dialog>
    </section>
  );
}
