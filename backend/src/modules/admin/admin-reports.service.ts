import { Prisma, RequestPriority, RequestStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  AdminReportsQuery,
  parseReportDateBound,
  ReportGranularity
} from "./admin-reports.schema.js";

const ALL_REQUEST_STATUSES: readonly RequestStatus[] = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW,
  RequestStatus.APPROVED,
  RequestStatus.ASSIGNED,
  RequestStatus.IN_PROGRESS,
  RequestStatus.RESOLVED,
  RequestStatus.REJECTED,
  RequestStatus.CANCELLED
];

const UNRESOLVED_REQUEST_STATUSES: readonly RequestStatus[] = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW,
  RequestStatus.APPROVED,
  RequestStatus.ASSIGNED,
  RequestStatus.IN_PROGRESS
];

const MAX_ZERO_FILL_BUCKETS = 366;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminReportStatusCounts = Record<RequestStatus, number>;

export interface AdminReportAppliedFiltersDto {
  startDate: string | null;
  endDate: string | null;
  statuses: RequestStatus[];
  priorities: RequestPriority[];
  categoryId: string | null;
  categoryName: string | null;
  campusId: string | null;
  campusName: string | null;
  blockId: string | null;
  blockName: string | null;
  granularity: ReportGranularity;
}

export interface AdminReportResolutionSummaryDto {
  resolved: number;
  unresolved: number;
  rejected: number;
  cancelled: number;
}

export interface AdminReportCategoryBreakdownItemDto {
  categoryId: string;
  categoryName: string;
  isActive: boolean;
  count: number;
}

export interface AdminReportPriorityBreakdownDto {
  LOW: number;
  MEDIUM: number;
  HIGH: number;
  unassigned: number;
}

export interface AdminReportBuildingBreakdownItemDto {
  blockId: string | null;
  blockName: string | null;
  isActive: boolean | null;
  count: number;
}

export interface AdminReportCampusBreakdownItemDto {
  campusId: string;
  campusName: string;
  campusCode: string;
  isActive: boolean;
  count: number;
  buildings: AdminReportBuildingBreakdownItemDto[];
}

export interface AdminReportActivityBucketDto {
  bucketStart: string;
  bucketEnd: string;
  submittedCount: number;
  lifecycleEvents: AdminReportStatusCounts;
  totalLifecycleEvents: number;
}

export interface AdminReportDto {
  generatedAt: string;
  appliedFilters: AdminReportAppliedFiltersDto;
  total: number;
  resolutionSummary: AdminReportResolutionSummaryDto;
  byStatus: AdminReportStatusCounts;
  byCategory: AdminReportCategoryBreakdownItemDto[];
  byPriority: AdminReportPriorityBreakdownDto;
  byLocation: AdminReportCampusBreakdownItemDto[];
  activity: {
    granularity: ReportGranularity;
    series: AdminReportActivityBucketDto[];
  };
}

function createZeroStatusCounts(): AdminReportStatusCounts {
  return Object.fromEntries(
    ALL_REQUEST_STATUSES.map((status) => [status, 0])
  ) as AdminReportStatusCounts;
}

function formatUtcDate(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, "0");
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function getBucketBounds(
  date: Date,
  granularity: ReportGranularity
): { bucketStart: string; bucketEnd: string } {
  const utcMidnight = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );

  if (granularity === "day") {
    const dayStr = formatUtcDate(utcMidnight);
    return { bucketStart: dayStr, bucketEnd: dayStr };
  }

  // ISO week starting Monday (UTC): Sunday=0 -> offset 6, Mon=1 -> offset 0, ..., Sat=6 -> offset 5
  const dayOfWeek = utcMidnight.getUTCDay();
  const daysFromMonday = (dayOfWeek + 6) % 7;
  const monday = new Date(utcMidnight.getTime() - daysFromMonday * DAY_MS);
  const sunday = new Date(monday.getTime() + 6 * DAY_MS);

  return {
    bucketStart: formatUtcDate(monday),
    bucketEnd: formatUtcDate(sunday)
  };
}

function buildEmptyBucket(
  bucketStart: string,
  bucketEnd: string
): AdminReportActivityBucketDto {
  return {
    bucketStart,
    bucketEnd,
    submittedCount: 0,
    lifecycleEvents: createZeroStatusCounts(),
    totalLifecycleEvents: 0
  };
}

function buildActivitySeries(
  submissionTimestamps: Array<{ createdAt: Date }>,
  lifecycleRows: Array<{ newStatus: RequestStatus; createdAt: Date }>,
  granularity: ReportGranularity,
  rangeStart: Date | null,
  rangeEnd: Date | null
): AdminReportActivityBucketDto[] {
  if (submissionTimestamps.length === 0 && lifecycleRows.length === 0) {
    return [];
  }

  const buckets = new Map<string, AdminReportActivityBucketDto>();

  // Pre-populate continuous date buckets when a bounded date range is selected (within safe cap)
  if (rangeStart && rangeEnd) {
    const stepDays = granularity === "week" ? 7 : 1;
    const startBounds = getBucketBounds(rangeStart, granularity);
    const endBounds = getBucketBounds(rangeEnd, granularity);
    const startUtc = new Date(`${startBounds.bucketStart}T00:00:00.000Z`);
    const endUtc = new Date(`${endBounds.bucketStart}T00:00:00.000Z`);
    const bucketCount =
      Math.floor((endUtc.getTime() - startUtc.getTime()) / (stepDays * DAY_MS)) + 1;

    if (bucketCount >= 1 && bucketCount <= MAX_ZERO_FILL_BUCKETS) {
      for (let i = 0; i < bucketCount; i++) {
        const cursor = new Date(startUtc.getTime() + i * stepDays * DAY_MS);
        const bounds = getBucketBounds(cursor, granularity);
        buckets.set(
          bounds.bucketStart,
          buildEmptyBucket(bounds.bucketStart, bounds.bucketEnd)
        );
      }
    }
  }

  for (const row of submissionTimestamps) {
    const bounds = getBucketBounds(row.createdAt, granularity);
    let bucket = buckets.get(bounds.bucketStart);
    if (!bucket) {
      bucket = buildEmptyBucket(bounds.bucketStart, bounds.bucketEnd);
      buckets.set(bounds.bucketStart, bucket);
    }
    bucket.submittedCount += 1;
  }

  for (const event of lifecycleRows) {
    const bounds = getBucketBounds(event.createdAt, granularity);
    let bucket = buckets.get(bounds.bucketStart);
    if (!bucket) {
      bucket = buildEmptyBucket(bounds.bucketStart, bounds.bucketEnd);
      buckets.set(bounds.bucketStart, bucket);
    }
    if (event.newStatus in bucket.lifecycleEvents) {
      bucket.lifecycleEvents[event.newStatus] += 1;
      bucket.totalLifecycleEvents += 1;
    }
  }

  return Array.from(buckets.values()).sort((a, b) =>
    a.bucketStart.localeCompare(b.bucketStart)
  );
}

/**
 * Generates a read-only, admin-authorized aggregate report from persisted
 * maintenance requests, reference data, and durable status history.
 * Never mutates data and never selects or returns requester PII or attachments.
 */
export async function getAdminMaintenanceReport(
  query: AdminReportsQuery
): Promise<AdminReportDto> {
  const startDateObj =
    query.startDate !== undefined
      ? parseReportDateBound(query.startDate, "start")
      : null;
  const endDateObj =
    query.endDate !== undefined
      ? parseReportDateBound(query.endDate, "end")
      : null;

  if (query.startDate !== undefined && !startDateObj) {
    throw new AppError("Invalid startDate parameter", 400, "VALIDATION_ERROR");
  }
  if (query.endDate !== undefined && !endDateObj) {
    throw new AppError("Invalid endDate parameter", 400, "VALIDATION_ERROR");
  }
  if (startDateObj && endDateObj && startDateObj.getTime() > endDateObj.getTime()) {
    throw new AppError(
      "startDate must be on or before endDate",
      400,
      "VALIDATION_ERROR"
    );
  }

  // Validate referenced category, campus, and building filters (including campus/building compatibility)
  const [selectedCategory, selectedCampus, selectedBlock] = await Promise.all([
    query.categoryId
      ? prisma.maintenanceCategory.findUnique({
          where: { id: query.categoryId },
          select: { id: true, name: true, isActive: true }
        })
      : Promise.resolve(null),
    query.campusId
      ? prisma.campus.findUnique({
          where: { id: query.campusId },
          select: { id: true, name: true, code: true, isActive: true }
        })
      : Promise.resolve(null),
    query.blockId
      ? prisma.block.findUnique({
          where: { id: query.blockId },
          select: { id: true, campusId: true, name: true, isActive: true }
        })
      : Promise.resolve(null)
  ]);

  if (query.categoryId && !selectedCategory) {
    throw new AppError(
      "Selected maintenance category does not exist",
      400,
      "INVALID_CATEGORY"
    );
  }

  if (query.campusId && !selectedCampus) {
    throw new AppError(
      "Selected campus does not exist",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (query.blockId && !selectedBlock) {
    throw new AppError(
      "Selected building does not exist",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  if (selectedCampus && selectedBlock && selectedBlock.campusId !== selectedCampus.id) {
    throw new AppError(
      "Selected building does not belong to the selected campus",
      400,
      "INVALID_LOCATION_HIERARCHY"
    );
  }

  const createdAtFilter: Prisma.DateTimeFilter | undefined =
    startDateObj || endDateObj
      ? {
          ...(startDateObj ? { gte: startDateObj } : {}),
          ...(endDateObj ? { lte: endDateObj } : {})
        }
      : undefined;

  const statusWhere: Prisma.MaintenanceRequestWhereInput =
    query.status && query.status.length > 0
      ? query.status.length === 1
        ? { status: query.status[0]! }
        : { status: { in: query.status } }
      : {};

  const priorityWhere: Prisma.MaintenanceRequestWhereInput =
    query.priority && query.priority.length > 0
      ? query.priority.length === 1
        ? { priority: query.priority[0]! }
        : { priority: { in: query.priority } }
      : {};

  const where: Prisma.MaintenanceRequestWhereInput = {
    ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
    ...statusWhere,
    ...priorityWhere,
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.campusId ? { campusId: query.campusId } : {}),
    ...(query.blockId ? { blockId: query.blockId } : {})
  };

  // Run all read-only aggregate queries consistently against the same filter criteria
  const [
    statusGroups,
    categoryGroups,
    priorityGroups,
    locationGroups,
    submissionTimestamps,
    lifecycleRows
  ] = await Promise.all([
    prisma.maintenanceRequest.groupBy({
      by: ["status"],
      where,
      _count: { _all: true }
    }),
    prisma.maintenanceRequest.groupBy({
      by: ["categoryId"],
      where,
      _count: { _all: true }
    }),
    prisma.maintenanceRequest.groupBy({
      by: ["priority"],
      where,
      _count: { _all: true }
    }),
    prisma.maintenanceRequest.groupBy({
      by: ["campusId", "blockId"],
      where,
      _count: { _all: true }
    }),
    prisma.maintenanceRequest.findMany({
      where,
      select: { createdAt: true },
      orderBy: { createdAt: "asc" }
    }),
    prisma.requestStatusHistory.findMany({
      where: {
        request: where,
        ...(createdAtFilter ? { createdAt: createdAtFilter } : {})
      },
      select: {
        newStatus: true,
        createdAt: true
      },
      orderBy: { createdAt: "asc" }
    })
  ]);

  // 1. Status counts & explicit resolved/unresolved/rejected/cancelled summary
  const byStatus = createZeroStatusCounts();
  let total = 0;
  for (const row of statusGroups) {
    if (row.status in byStatus) {
      byStatus[row.status] = row._count._all;
      total += row._count._all;
    }
  }

  const unresolved = UNRESOLVED_REQUEST_STATUSES.reduce(
    (sum, status) => sum + byStatus[status],
    0
  );
  const resolutionSummary: AdminReportResolutionSummaryDto = {
    resolved: byStatus[RequestStatus.RESOLVED],
    unresolved,
    rejected: byStatus[RequestStatus.REJECTED],
    cancelled: byStatus[RequestStatus.CANCELLED]
  };

  // 2. Priority breakdown (persisted application priorities LOW, MEDIUM, HIGH)
  const byPriority: AdminReportPriorityBreakdownDto = {
    LOW: 0,
    MEDIUM: 0,
    HIGH: 0,
    unassigned: 0
  };
  for (const row of priorityGroups) {
    if (row.priority === RequestPriority.LOW) {
      byPriority.LOW = row._count._all;
    } else if (row.priority === RequestPriority.MEDIUM) {
      byPriority.MEDIUM = row._count._all;
    } else if (row.priority === RequestPriority.HIGH) {
      byPriority.HIGH = row._count._all;
    } else {
      byPriority.unassigned += row._count._all;
    }
  }

  // 3. Category breakdown (include active categories with zero matching requests, plus any matched inactive categories)
  const categoryCountMap = new Map<string, number>();
  for (const row of categoryGroups) {
    categoryCountMap.set(row.categoryId, row._count._all);
  }
  const matchedCategoryIds = Array.from(categoryCountMap.keys());

  const categories = selectedCategory
    ? [selectedCategory]
    : await prisma.maintenanceCategory.findMany({
        where:
          matchedCategoryIds.length > 0
            ? {
                OR: [{ isActive: true }, { id: { in: matchedCategoryIds } }]
              }
            : { isActive: true },
        select: { id: true, name: true, isActive: true },
        orderBy: { name: "asc" }
      });

  const byCategory: AdminReportCategoryBreakdownItemDto[] = categories.map((cat) => ({
    categoryId: cat.id,
    categoryName: cat.name,
    isActive: cat.isActive,
    count: categoryCountMap.get(cat.id) ?? 0
  }));

  // 4. Campus & building breakdown (preserving persisted campus -> block relationships without inventing values)
  const matchedCampusIds = Array.from(
    new Set(locationGroups.map((row) => row.campusId))
  );
  const matchedBlockIds = Array.from(
    new Set(
      locationGroups
        .map((row) => row.blockId)
        .filter((id): id is string => id !== null)
    )
  );

  const effectiveCampusId = selectedCampus?.id ?? selectedBlock?.campusId ?? null;

  const campuses = await prisma.campus.findMany({
    where: effectiveCampusId
      ? { id: effectiveCampusId }
      : matchedCampusIds.length > 0
        ? { OR: [{ isActive: true }, { id: { in: matchedCampusIds } }] }
        : { isActive: true },
    select: { id: true, name: true, code: true, isActive: true },
    orderBy: { name: "asc" }
  });

  const campusIdsForBlocks = campuses.map((c) => c.id);
  const blocks = selectedBlock
    ? [selectedBlock]
    : campusIdsForBlocks.length > 0
      ? await prisma.block.findMany({
          where: {
            campusId: { in: campusIdsForBlocks },
            ...(matchedBlockIds.length > 0
              ? { OR: [{ isActive: true }, { id: { in: matchedBlockIds } }] }
              : { isActive: true })
          },
          select: { id: true, campusId: true, name: true, isActive: true },
          orderBy: { name: "asc" }
        })
      : [];

  const countsByCampusBlock = new Map<string, Map<string | null, number>>();
  for (const row of locationGroups) {
    let blockMap = countsByCampusBlock.get(row.campusId);
    if (!blockMap) {
      blockMap = new Map<string | null, number>();
      countsByCampusBlock.set(row.campusId, blockMap);
    }
    blockMap.set(row.blockId, (blockMap.get(row.blockId) ?? 0) + row._count._all);
  }

  const blocksByCampus = new Map<
    string,
    Array<{ id: string; campusId: string; name: string; isActive: boolean }>
  >();
  for (const block of blocks) {
    const list = blocksByCampus.get(block.campusId) ?? [];
    list.push(block);
    blocksByCampus.set(block.campusId, list);
  }

  const byLocation: AdminReportCampusBreakdownItemDto[] = campuses.map((campus) => {
    const blockCountMap = countsByCampusBlock.get(campus.id);
    const campusBlocks = blocksByCampus.get(campus.id) ?? [];

    const buildings: AdminReportBuildingBreakdownItemDto[] = campusBlocks.map(
      (block) => ({
        blockId: block.id,
        blockName: block.name,
        isActive: block.isActive,
        count: blockCountMap?.get(block.id) ?? 0
      })
    );

    const nullBlockCount = blockCountMap?.get(null) ?? 0;
    if (nullBlockCount > 0) {
      buildings.push({
        blockId: null,
        blockName: null,
        isActive: null,
        count: nullBlockCount
      });
    }

    const campusTotal = blockCountMap
      ? Array.from(blockCountMap.values()).reduce((sum, count) => sum + count, 0)
      : 0;

    return {
      campusId: campus.id,
      campusName: campus.name,
      campusCode: campus.code,
      isActive: campus.isActive,
      count: campusTotal,
      buildings
    };
  });

  // 5. Activity time-series (submissions by createdAt + durable lifecycle events)
  const activitySeries = buildActivitySeries(
    submissionTimestamps,
    lifecycleRows,
    query.granularity,
    startDateObj,
    endDateObj
  );

  // Resolve campus name cleanly even if only blockId was filtered
  const appliedCampusName =
    selectedCampus?.name ??
    (selectedBlock
      ? campuses.find((c) => c.id === selectedBlock.campusId)?.name ?? null
      : null);

  return {
    generatedAt: new Date().toISOString(),
    appliedFilters: {
      startDate: startDateObj ? startDateObj.toISOString() : null,
      endDate: endDateObj ? endDateObj.toISOString() : null,
      statuses: query.status ?? [],
      priorities: query.priority ?? [],
      categoryId: selectedCategory?.id ?? null,
      categoryName: selectedCategory?.name ?? null,
      campusId: selectedCampus?.id ?? null,
      campusName: selectedCampus ? appliedCampusName : null,
      blockId: selectedBlock?.id ?? null,
      blockName: selectedBlock?.name ?? null,
      granularity: query.granularity
    },
    total,
    resolutionSummary,
    byStatus,
    byCategory,
    byPriority,
    byLocation,
    activity: {
      granularity: query.granularity,
      series: activitySeries
    }
  };
}
