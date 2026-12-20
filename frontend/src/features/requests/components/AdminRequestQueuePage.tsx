import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Button } from "../../../components/ui/Button";
import { DataTable, type DataTableColumn } from "../../../components/ui/DataTable";
import { StatusBadge } from "../../../components/ui/StatusBadge";
import { TextInput } from "../../../components/ui/TextInput";
import { useAuth } from "../../auth/AuthContext";
import { useLanguage } from "../../../lib/LanguageContext";
import {
  listRequestBlocks,
  listRequestCampuses,
  listRequestCategories,
  type RequestBlockOption,
  type RequestCampusOption,
  type RequestCategoryOption,
} from "../api/referenceDataApi";
import { RequestApiError, listMaintenanceRequests } from "../api/requestsApi";
import { getEffectiveRequestPriority } from "../status";
import type {
  MaintenanceRequest,
  MaintenanceRequestListMeta,
  MaintenanceRequestPriority,
  MaintenanceRequestStatus,
} from "../types";

const statuses: readonly MaintenanceRequestStatus[] = [
  "SUBMITTED", "UNDER_REVIEW", "APPROVED", "ASSIGNED", "IN_PROGRESS",
  "RESOLVED", "REJECTED", "CANCELLED",
];
const pageSizes = [25, 50, 100];
const dateFormatters: Record<"en" | "tr", Intl.DateTimeFormat> = {
  en: new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }),
  tr: new Intl.DateTimeFormat("tr-TR", { dateStyle: "medium", timeStyle: "short" }),
};

type SortOption = "createdAt:desc" | "createdAt:asc" | "priority:desc" | "priority:asc";
interface QueueRow { request: MaintenanceRequest; date: string }

function formatDate(value: string, language: "en" | "tr"): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : dateFormatters[language].format(date);
}

function initialStatuses(searchParams: URLSearchParams): MaintenanceRequestStatus[] {
  return [...new Set(searchParams.getAll("status").flatMap((value) => value.split(",")))].filter(
    (value): value is MaintenanceRequestStatus => statuses.includes(value as MaintenanceRequestStatus),
  );
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

export function AdminRequestQueuePage() {
  const { getAccessToken } = useAuth();
  const { language, t } = useLanguage();
  const [searchParams] = useSearchParams();
  const [requests, setRequests] = useState<MaintenanceRequest[]>([]);
  const [meta, setMeta] = useState<MaintenanceRequestListMeta>({ page: 1, limit: 25, total: 0, totalPages: 0 });
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(25);
  const [selectedStatuses, setSelectedStatuses] = useState<MaintenanceRequestStatus[]>(() => initialStatuses(searchParams));
  const [priority, setPriority] = useState<MaintenanceRequestPriority | "">("");
  const [categoryId, setCategoryId] = useState("");
  const [campusId, setCampusId] = useState("");
  const [blockId, setBlockId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("createdAt:desc");
  const [loadedRequestKey, setLoadedRequestKey] = useState("");
  const [requestError, setRequestError] = useState<{ key: string; error: unknown } | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const [categories, setCategories] = useState<RequestCategoryOption[]>([]);
  const [campuses, setCampuses] = useState<RequestCampusOption[]>([]);
  const [blocks, setBlocks] = useState<RequestBlockOption[]>([]);
  const [optionsCompletedKey, setOptionsCompletedKey] = useState<number | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [optionsRetryKey, setOptionsRetryKey] = useState(0);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSearch(searchInput.trim()), 350);
    return () => window.clearTimeout(timeout);
  }, [searchInput]);

  useEffect(() => {
    let active = true;
    void getAccessToken()
      .then((token) => Promise.all([
        listRequestCategories(token),
        listRequestCampuses(token),
      ]))
      .then(([nextCategories, nextCampuses]) => {
        if (active) {
          setCategories(nextCategories);
          setCampuses(nextCampuses);
        }
      })
      .catch((caught: unknown) => {
        if (active) setOptionsError(caught instanceof Error ? caught.message : t("adminQueue.optionsError"));
      })
      .finally(() => { if (active) setOptionsCompletedKey(optionsRetryKey); });
    return () => { active = false; };
  }, [getAccessToken, optionsRetryKey, t]);

  const optionsLoading = optionsCompletedKey !== optionsRetryKey;

  useEffect(() => {
    if (!campusId) return;
    const controller = new AbortController();
    let active = true;
    void getAccessToken()
      .then((token) => listRequestBlocks(token, campusId, controller.signal))
      .then((nextBlocks) => { if (active) setBlocks(nextBlocks); })
      .catch((caught: unknown) => {
        if (active && !isAbort(caught)) setOptionsError(caught instanceof Error ? caught.message : t("adminQueue.optionsError"));
      });
    return () => { active = false; controller.abort(); };
  }, [campusId, getAccessToken, optionsRetryKey, t]);

  const searchPending = searchInput.trim() !== search;
  const requestKey = JSON.stringify({ page, limit, selectedStatuses, priority, campusId, blockId, categoryId, search, sort, retryKey });
  useEffect(() => {
    const controller = new AbortController();
    if (searchPending) return () => controller.abort();
    void getAccessToken()
      .then((token) => listMaintenanceRequests(token, {
        page,
        limit,
        status: selectedStatuses,
        ...(priority ? { priority } : {}),
        ...(campusId ? { campusId } : {}),
        ...(blockId ? { blockId } : {}),
        ...(categoryId ? { categoryId } : {}),
        ...(search ? { search } : {}),
        sortBy: sort.split(":")[0] as "createdAt" | "priority",
        sortOrder: sort.split(":")[1] as "asc" | "desc",
      }, controller.signal))
      .then((result) => {
        if (controller.signal.aborted) return;
        setRequests(result.requests);
        setMeta(result.meta);
        if (result.meta.totalPages > 0 && page > result.meta.totalPages) setPage(result.meta.totalPages);
      })
      .catch((caught: unknown) => {
        if (!controller.signal.aborted && !isAbort(caught)) setRequestError({ key: requestKey, error: caught });
      })
      .finally(() => { if (!controller.signal.aborted) setLoadedRequestKey(requestKey); });
    return () => controller.abort();
  }, [getAccessToken, page, limit, selectedStatuses, priority, campusId, blockId, categoryId, search, sort, retryKey, searchPending, requestKey]);

  const tableRows = useMemo<QueueRow[]>(
    () => requests.map((request) => ({ request, date: formatDate(request.createdAt, language) })),
    [requests, language],
  );
  const columns = useMemo<DataTableColumn<QueueRow>[]>(() => [
    {
      key: "request", header: t("requests.request"), className: "requests-row__request",
      render: ({ request }) => <Link className="requests-row__link" to={`/admin/requests/${request.id}`}><strong>{request.requestNumber}</strong><span className="admin-queue__long-text">{request.title}</span></Link>,
    },
    { key: "category", header: t("requests.category"), render: ({ request }) => request.category.name },
    { key: "location", header: t("requests.location"), render: ({ request }) => [request.campus.name, request.block?.name].filter(Boolean).join(" / ") || t("requests.notProvided") },
    { key: "requester", header: t("adminQueue.requester"), render: ({ request }) => <span className="admin-queue__long-text">{request.requester?.displayName || request.requester?.email || t("requests.notProvided")}</span> },
    { key: "status", header: t("requests.status"), render: ({ request }) => <StatusBadge status={request.status} /> },
    { key: "priority", header: t("requests.priority"), render: ({ request }) => t(`priority.${getEffectiveRequestPriority(request.priority).toLowerCase()}` as "priority.low" | "priority.medium" | "priority.high") },
    { key: "date", header: t("requests.submitted"), render: ({ request, date }) => <time dateTime={request.createdAt}>{date}</time> },
  ], [t]);

  const hasFilters = Boolean(selectedStatuses.length || priority || categoryId || campusId || blockId || searchInput.trim() || sort !== "createdAt:desc");
  const requestLoading = searchPending || loadedRequestKey !== requestKey;
  const error = requestError?.key === requestKey ? requestError.error : null;
  const changeStatuses = useCallback((status: MaintenanceRequestStatus, checked: boolean) => {
    setSelectedStatuses((current) => checked ? [...current, status] : current.filter((item) => item !== status));
    setPage(1);
  }, []);
  function clearAll() {
    setSelectedStatuses([]); setPriority(""); setCategoryId(""); setCampusId(""); setBlockId("");
    setSearchInput(""); setSearch(""); setSort("createdAt:desc"); setPage(1);
  }

  const unauthorized = error instanceof RequestApiError && error.status === 401;
  const optionsUnauthorized = /\b401\b|unauthori[sz]ed/i.test(optionsError);
  return (
    <section className="requests-panel admin-queue" aria-labelledby="admin-queue-title">
      <header className="requests-heading admin-queue__heading">
        <div><p className="requests-heading__eyebrow">{t("adminQueue.eyebrow")}</p><h1 id="admin-queue-title">{t("adminQueue.title")}</h1><p className="admin-queue__total" role="status">{t("adminQueue.total", { count: meta.total })}</p></div>
        <Button variant="secondary" className="admin-queue__refresh-button" type="button" loading={requestLoading} loadingLabel={t("adminQueue.refreshing")} onClick={() => setRetryKey((value) => value + 1)}>{requestLoading ? t("adminQueue.refreshing") : t("adminQueue.refresh")}</Button>
      </header>

      <div className="admin-queue__filters" aria-label={t("adminQueue.filters")}>
        <div className="admin-queue__search-row">
          <TextInput id="admin-request-search" label={t("adminQueue.search")} value={searchInput} onChange={(event) => { setSearchInput(event.target.value); setPage(1); }} placeholder={t("adminQueue.searchPlaceholder")} />
          {searchInput && <Button variant="outline" type="button" onClick={() => { setSearchInput(""); setSearch(""); setPage(1); }}>{t("adminQueue.clearSearch")}</Button>}
        </div>
        <fieldset className="admin-queue__statuses"><legend>{t("requests.status")}</legend>
          {statuses.map((status) => <label key={status}><input type="checkbox" checked={selectedStatuses.includes(status)} onChange={(event) => changeStatuses(status, event.target.checked)} /><StatusBadge status={status} /></label>)}
        </fieldset>
        <div className="admin-queue__selects">
          <div className="form-field"><label htmlFor="queue-priority">{t("requests.priority")}</label><select id="queue-priority" value={priority} onChange={(event) => { setPriority(event.target.value as MaintenanceRequestPriority | ""); setPage(1); }}><option value="">{t("adminQueue.allPriorities")}</option>{(["LOW", "MEDIUM", "HIGH"] as const).map((value) => <option key={value} value={value}>{t(`priority.${value.toLowerCase()}` as "priority.low" | "priority.medium" | "priority.high")}</option>)}</select></div>
          <div className="form-field"><label htmlFor="queue-category">{t("requests.category")}</label><select id="queue-category" value={categoryId} disabled={optionsLoading} onChange={(event) => { setCategoryId(event.target.value); setPage(1); }}><option value="">{t("adminQueue.allCategories")}</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="form-field"><label htmlFor="queue-campus">{t("requests.campus")}</label><select id="queue-campus" value={campusId} disabled={optionsLoading} onChange={(event) => { setCampusId(event.target.value); setBlockId(""); setPage(1); }}><option value="">{t("adminQueue.allCampuses")}</option>{campuses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="form-field"><label htmlFor="queue-building">{t("requests.building")}</label><select id="queue-building" value={blockId} disabled={!campusId} onChange={(event) => { setBlockId(event.target.value); setPage(1); }}><option value="">{t("adminQueue.allBuildings")}</option>{blocks.filter((item) => item.campusId === campusId).map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></div>
          <div className="form-field"><label htmlFor="queue-sort">{t("adminQueue.sort")}</label><select id="queue-sort" value={sort} onChange={(event) => { setSort(event.target.value as SortOption); setPage(1); }}><option value="createdAt:desc">{t("adminQueue.newest")}</option><option value="createdAt:asc">{t("adminQueue.oldest")}</option><option value="priority:desc">{t("adminQueue.highestPriority")}</option><option value="priority:asc">{t("adminQueue.lowestPriority")}</option></select></div>
          <div className="form-field"><label htmlFor="queue-limit">{t("adminQueue.pageSize")}</label><select id="queue-limit" value={limit} onChange={(event) => { setLimit(Number(event.target.value)); setPage(1); }}>{pageSizes.map((size) => <option value={size} key={size}>{size}</option>)}</select></div>
        </div>
        <Button variant="outline" type="button" disabled={!hasFilters} onClick={clearAll}>{t("adminQueue.clearFilters")}</Button>
        {optionsError && <div className="admin-queue__options-error" role="alert"><span>{optionsError}</span>{optionsUnauthorized ? <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link> : <Button variant="outline" type="button" onClick={() => { setOptionsError(""); setOptionsRetryKey((value) => value + 1); }}>{t("adminQueue.retryOptions")}</Button>}</div>}
      </div>

      {error ? <div className="requests-state requests-state--error" role="alert"><p>{error instanceof Error ? error.message : t("adminQueue.loadError")}</p>{unauthorized ? <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link> : <Button variant="secondary" type="button" onClick={() => setRetryKey((value) => value + 1)}>{t("adminQueue.retry")}</Button>}</div> : (
        <DataTable
          ariaLabel={t("adminQueue.tableLabel")}
          columns={columns}
          rows={tableRows}
          getRowKey={({ request }) => request.id}
          emptyMessage={t(hasFilters ? "adminQueue.noMatches" : "adminQueue.empty")}
          loadingMessage={t("adminQueue.loading")}
          loading={requestLoading}
          actionsHeader={t("adminQueue.action")}
          gridTemplateColumns="minmax(145px,1.2fr) minmax(100px,.8fr) minmax(130px,1fr) minmax(130px,1fr) minmax(120px,.8fr) minmax(95px,.6fr) minmax(140px,1fr) minmax(95px,.7fr)"
          renderRowActions={({ request }) => <Link className="ui-button ui-button--outline admin-queue__detail-link" to={`/admin/requests/${request.id}`}>{t("adminQueue.openDetails")}</Link>}
        />
      )}

      {!error && meta.total > 0 && <nav className="admin-queue__pagination" aria-label={t("adminQueue.pagination")}>
        <Button variant="outline" type="button" disabled={requestLoading || page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t("requests.previous")}</Button>
        <span>{t("adminQueue.pageSummary", { page: meta.page, pages: meta.totalPages, total: meta.total })}</span>
        <Button variant="outline" type="button" disabled={requestLoading || page >= meta.totalPages} onClick={() => setPage((value) => value + 1)}>{t("requests.next")}</Button>
      </nav>}
    </section>
  );
}
