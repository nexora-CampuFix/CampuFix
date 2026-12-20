import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui/Button";
import { DataTable, type DataTableColumn } from "../../components/ui/DataTable";
import { useAuth } from "../auth/AuthContext";
import { listRequestBlocks, listRequestCampuses, listRequestCategories, type RequestBlockOption, type RequestCampusOption, type RequestCategoryOption } from "../requests/api/referenceDataApi";
import { useLanguage, type TranslationKey } from "../../lib/LanguageContext";
import { AdminReportsApiError, getAdminReport, reportStatuses, type AdminReport, type AdminReportFilters, type ReportGranularity, type ReportStatus } from "./api/adminReportsApi";
import type { MaintenanceRequestPriority } from "../requests/types";

const priorities: readonly MaintenanceRequestPriority[] = ["LOW", "MEDIUM", "HIGH"];
const statusKeys: Record<ReportStatus, TranslationKey> = {
  SUBMITTED: "status.submitted", UNDER_REVIEW: "status.underReview", APPROVED: "status.approved", ASSIGNED: "status.assigned",
  IN_PROGRESS: "status.inProgress", RESOLVED: "status.resolved", REJECTED: "status.rejected", CANCELLED: "status.cancelled",
};
const initialFilters: AdminReportFilters = { startDate: "", endDate: "", statuses: [], priorities: [], categoryId: "", campusId: "", blockId: "", granularity: "day" };

function formatNumber(value: number, language: "en" | "tr") {
  return new Intl.NumberFormat(language === "tr" ? "tr-TR" : "en-US").format(value);
}
function formatDate(value: string, language: "en" | "tr") {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(language === "tr" ? "tr-TR" : "en-US", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

export function AdminReportsPage() {
  const { getAccessToken } = useAuth();
  const { language, t } = useLanguage();
  const [filters, setFilters] = useState(initialFilters);
  const [report, setReport] = useState<AdminReport | null>(null);
  const [categories, setCategories] = useState<RequestCategoryOption[]>([]);
  const [campuses, setCampuses] = useState<RequestCampusOption[]>([]);
  const [buildingsData, setBuildingsData] = useState<{ campusId: string; items: RequestBlockOption[] }>({ campusId: "", items: [] });
  const [loadedReportKey, setLoadedReportKey] = useState("");
  const [queryError, setQueryError] = useState<{ key: string; error: unknown } | null>(null);
  const [loadedReferenceKey, setLoadedReferenceKey] = useState(-1);
  const [referenceFailure, setReferenceFailure] = useState<{ key: number; error: string } | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  const reportKey = `${JSON.stringify(filters)}:${retryKey}`;
  const referenceLoading = loadedReferenceKey !== retryKey;
  const referenceError = referenceFailure?.key === retryKey ? referenceFailure.error : "";
  const buildings = buildingsData.campusId === filters.campusId ? buildingsData.items : [];
  const buildingLoading = Boolean(filters.campusId) && buildingsData.campusId !== filters.campusId;
  const loading = loadedReportKey !== reportKey;
  const error = queryError?.key === reportKey ? queryError.error : null;
  const dateRangeInvalid = Boolean(filters.startDate && filters.endDate && filters.startDate > filters.endDate);
  const dateError = dateRangeInvalid ? t("adminReports.dateRangeInvalid") : "";

  useEffect(() => {
    const controller = new AbortController();
    void getAccessToken().then((token) => Promise.all([
      listRequestCategories(token, controller.signal), listRequestCampuses(token, controller.signal),
    ])).then(([categoryData, campusData]) => {
      if (controller.signal.aborted) return;
      setCategories(categoryData); setCampuses(campusData);
    }).catch((caught: unknown) => {
      if (!controller.signal.aborted) setReferenceFailure({ key: retryKey, error: caught instanceof Error ? caught.message : t("adminReports.referenceError") });
    }).finally(() => { if (!controller.signal.aborted) setLoadedReferenceKey(retryKey); });
    return () => controller.abort();
  }, [getAccessToken, retryKey, t]);

  useEffect(() => {
    const controller = new AbortController();
    if (dateRangeInvalid) return () => controller.abort();
    void getAccessToken().then((token) => getAdminReport(token, filters, controller.signal))
      .then((result) => { if (!controller.signal.aborted) setReport(result); })
      .catch((caught: unknown) => { if (!controller.signal.aborted && !(caught instanceof DOMException && caught.name === "AbortError")) setQueryError({ key: reportKey, error: caught }); })
      .finally(() => { if (!controller.signal.aborted) setLoadedReportKey(reportKey); });
    return () => controller.abort();
  }, [dateRangeInvalid, filters, getAccessToken, reportKey]);

  useEffect(() => {
    if (!filters.campusId) return;
    const controller = new AbortController();
    void getAccessToken().then((token) => listRequestBlocks(token, filters.campusId, controller.signal))
      .then((items) => { if (!controller.signal.aborted) setBuildingsData({ campusId: filters.campusId, items }); })
      .catch((caught: unknown) => { if (!controller.signal.aborted) setReferenceFailure({ key: retryKey, error: caught instanceof Error ? caught.message : t("adminReports.referenceError") }); });
    return () => controller.abort();
  }, [filters.campusId, getAccessToken, retryKey, t]);

  const unauthorized = error instanceof AdminReportsApiError && error.status === 401;
  const reportErrorMessage = error instanceof AdminReportsApiError && error.status === 403
    ? t(error.code === "ACCOUNT_SUSPENDED" ? "adminReports.suspended" : "adminReports.forbidden")
    : error instanceof Error ? error.message : t("adminReports.error");
  const hasFilters = Object.keys(initialFilters).some((key) => {
    const value = filters[key as keyof AdminReportFilters];
    return Array.isArray(value) ? value.length > 0 : value !== "" && value !== "day";
  });

  const statusRows = useMemo(() => report ? reportStatuses.map((status) => ({ status, count: report.byStatus[status] })) : [], [report]);
  const statusColumns = useMemo<DataTableColumn<(typeof statusRows)[number]>[]>(() => [
    { key: "status", header: t("adminReports.status"), render: (row) => t(statusKeys[row.status]) },
    { key: "count", header: t("adminReports.count"), render: (row) => formatNumber(row.count, language) },
  ], [language, t]);
  const categoryColumns = useMemo<DataTableColumn<AdminReport["byCategory"][number]>[]>(() => [
    { key: "category", header: t("adminReports.category"), render: (row) => <>{row.categoryName}{!row.isActive && <span className="report-muted"> · {t("adminReports.inactive")}</span>}</> },
    { key: "count", header: t("adminReports.count"), render: (row) => formatNumber(row.count, language) },
  ], [language, t]);

  function patchFilters(patch: Partial<AdminReportFilters>) { setFilters((current) => ({ ...current, ...patch })); }
  function toggleStatus(status: ReportStatus) { patchFilters({ statuses: filters.statuses.includes(status) ? filters.statuses.filter((value) => value !== status) : [...filters.statuses, status] }); }
  function togglePriority(priority: MaintenanceRequestPriority) { patchFilters({ priorities: filters.priorities.includes(priority) ? filters.priorities.filter((value) => value !== priority) : [...filters.priorities, priority] }); }

  return (
    <section className="requests-panel admin-reports" aria-labelledby="admin-reports-title">
      <header className="requests-heading admin-reports__heading">
        <div><p className="requests-heading__eyebrow">{t("adminReports.eyebrow")}</p><h1 id="admin-reports-title">{t("adminReports.title")}</h1><p>{t("adminReports.subtitle")}</p></div>
        <Button variant="secondary" className="admin-reports__refresh-button" type="button" loading={loading || referenceLoading} loadingLabel={t("adminReports.refreshing")} onClick={() => setRetryKey((key) => key + 1)}>{loading || referenceLoading ? t("adminReports.refreshing") : t("adminReports.refresh")}</Button>
      </header>

      <section className="admin-reports__filters" aria-label={t("adminReports.filters")}>
        <div className="admin-reports__filter-grid">
          <label className="form-field"><span>{t("adminReports.startDate")}</span><input type="date" value={filters.startDate} onChange={(event) => patchFilters({ startDate: event.target.value })} /></label>
          <label className="form-field"><span>{t("adminReports.endDate")}</span><input type="date" value={filters.endDate} onChange={(event) => patchFilters({ endDate: event.target.value })} /></label>
          <label className="form-field"><span>{t("adminReports.category")}</span><select value={filters.categoryId} onChange={(event) => patchFilters({ categoryId: event.target.value })}><option value="">{t("adminReports.allCategories")}</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="form-field"><span>{t("adminReports.campus")}</span><select value={filters.campusId} onChange={(event) => { setBuildingsData({ campusId: "", items: [] }); patchFilters({ campusId: event.target.value, blockId: "" }); }}><option value="">{t("adminReports.allCampuses")}</option>{campuses.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="form-field"><span>{t("adminReports.building")}</span><select value={filters.blockId} disabled={!filters.campusId || referenceLoading || buildingLoading} onChange={(event) => patchFilters({ blockId: event.target.value })}><option value="">{buildingLoading ? t("adminReports.loadingBuildings") : t("adminReports.allBuildings")}</option>{buildings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="form-field"><span>{t("adminReports.granularity")}</span><select value={filters.granularity} onChange={(event) => patchFilters({ granularity: event.target.value as ReportGranularity })}><option value="day">{t("adminReports.daily")}</option><option value="week">{t("adminReports.weekly")}</option></select></label>
        </div>
        <fieldset className="admin-reports__choices"><legend>{t("adminReports.statuses")}</legend>{reportStatuses.map((status) => <label key={status}><input type="checkbox" checked={filters.statuses.includes(status)} onChange={() => toggleStatus(status)} />{t(statusKeys[status])}</label>)}</fieldset>
        <fieldset className="admin-reports__choices"><legend>{t("adminReports.priorities")}</legend>{priorities.map((priority) => <label key={priority}><input type="checkbox" checked={filters.priorities.includes(priority)} onChange={() => togglePriority(priority)} />{t(`priority.${priority.toLowerCase()}` as "priority.low" | "priority.medium" | "priority.high")}</label>)}</fieldset>
        <div className="admin-reports__filter-actions"><Button variant="outline" type="button" disabled={!hasFilters} onClick={() => setFilters(initialFilters)}>{t("adminReports.reset")}</Button>{dateError && <p className="form-error" role="alert">{dateError}</p>}</div>
      </section>

      {referenceError && <p className="form-error" role="alert">{referenceError} <Button variant="outline" type="button" onClick={() => setRetryKey((key) => key + 1)}>{t("adminReports.retry")}</Button></p>}
      {dateRangeInvalid ? <p className="form-error" role="alert">{dateError}</p> : error ? <div className="requests-state requests-state--error" role="alert"><h2>{t("adminReports.errorTitle")}</h2><p>{reportErrorMessage}</p>{unauthorized ? <Link className="ui-button ui-button--outline" to="/login">{t("route.returnToSignIn")}</Link> : <Button variant="secondary" type="button" onClick={() => setRetryKey((key) => key + 1)}>{t("adminReports.retry")}</Button>}</div> : loading || referenceLoading ? <p className="requests-state" role="status">{t("adminReports.loading")}</p> : report ? <>
        <div className="admin-reports__active-filters" aria-live="polite"><strong>{t("adminReports.activeFilters")}</strong><span>{report.appliedFilters.startDate ? `${t("adminReports.startDate")}: ${formatDate(report.appliedFilters.startDate, language)}` : t("adminReports.anyDate")}</span><span>{report.appliedFilters.endDate ? `${t("adminReports.endDate")}: ${formatDate(report.appliedFilters.endDate, language)}` : t("adminReports.anyDate")}</span><span>{report.appliedFilters.statuses.length ? report.appliedFilters.statuses.map((item) => t(statusKeys[item])).join(", ") : t("adminReports.allStatuses")}</span><span>{report.appliedFilters.priorities.length ? report.appliedFilters.priorities.join(", ") : t("adminReports.allPriorities")}</span><span>{report.appliedFilters.categoryName ?? t("adminReports.allCategories")}</span><span>{report.appliedFilters.campusName ?? t("adminReports.allCampuses")}</span><span>{report.appliedFilters.blockName ?? t("adminReports.allBuildings")}</span><span>{report.activity.granularity === "day" ? t("adminReports.daily") : t("adminReports.weekly")}</span><small>{t("adminReports.generatedAt", { date: formatDate(report.generatedAt, language) })}</small></div>
        <div className="admin-reports__summary" aria-label={t("adminReports.summary")}>
          {([["total", report.total], ["resolved", report.resolutionSummary.resolved], ["unresolved", report.resolutionSummary.unresolved], ["rejected", report.resolutionSummary.rejected], ["cancelled", report.resolutionSummary.cancelled]] as const).map(([key, value]) => <article className="admin-reports__metric" key={key}><span>{t(`adminReports.metric.${key}` as "adminReports.metric.total" | "adminReports.metric.resolved" | "adminReports.metric.unresolved" | "adminReports.metric.rejected" | "adminReports.metric.cancelled")}</span><strong>{formatNumber(value, language)}</strong></article>)}
        </div>
        {report.total === 0 && <p className="request-empty-state" role="status">{t(hasFilters ? "adminReports.emptyFiltered" : "adminReports.empty")}</p>}
        <div className="admin-reports__grid">
          <section className="admin-reports__section"><h2>{t("adminReports.byStatus")}</h2><DataTable ariaLabel={t("adminReports.byStatus")} columns={statusColumns} rows={statusRows} getRowKey={(row) => row.status} emptyMessage={t("adminReports.emptyBreakdown")} loadingMessage={t("adminReports.loading")} /></section>
          <section className="admin-reports__section"><h2>{t("adminReports.byCategory")}</h2><DataTable ariaLabel={t("adminReports.byCategory")} columns={categoryColumns} rows={report.byCategory} getRowKey={(row) => row.categoryId} emptyMessage={t("adminReports.emptyBreakdown")} loadingMessage={t("adminReports.loading")} /></section>
          <section className="admin-reports__section"><h2>{t("adminReports.byPriority")}</h2><div className="admin-reports__simple-list">{priorities.map((priority) => <p key={priority}><span>{t(`priority.${priority.toLowerCase()}` as "priority.low" | "priority.medium" | "priority.high")}</span><strong>{formatNumber(report.byPriority[priority], language)}</strong></p>)}<p><span>{t("adminReports.unassigned")}</span><strong>{formatNumber(report.byPriority.unassigned, language)}</strong></p></div></section>
          <section className="admin-reports__section"><h2>{t("adminReports.byLocation")}</h2>{report.byLocation.length ? <div className="admin-reports__locations">{report.byLocation.map((campus) => <article key={campus.campusId}><h3>{campus.campusName} <span>({formatNumber(campus.count, language)})</span></h3>{campus.buildings.map((building, index) => <p key={building.blockId ?? `unspecified-${index}`}><span>{building.blockName ?? t("adminReports.unspecifiedBuilding")}</span><strong>{formatNumber(building.count, language)}</strong></p>)}</article>)}</div> : <p>{t("adminReports.emptyBreakdown")}</p>}</section>
          <section className="admin-reports__section admin-reports__section--wide"><h2>{t("adminReports.activityTitle")}</h2>{report.activity.series.length ? <div className="admin-reports__table-scroll"><table><thead><tr><th>{t("adminReports.period")}</th><th>{t("adminReports.submissions")}</th><th>{t("adminReports.lifecycleEvents")}</th></tr></thead><tbody>{report.activity.series.map((bucket) => <tr key={bucket.bucketStart}><td>{formatDate(bucket.bucketStart, language)}{bucket.bucketEnd !== bucket.bucketStart ? ` – ${formatDate(bucket.bucketEnd, language)}` : ""}</td><td>{formatNumber(bucket.submittedCount, language)}</td><td>{formatNumber(bucket.totalLifecycleEvents, language)}</td></tr>)}</tbody></table></div> : <p>{t("adminReports.noActivity")}</p>}</section>
        </div>
      </> : null}
    </section>
  );
}
