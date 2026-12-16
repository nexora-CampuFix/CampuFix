import { RequestStatus } from "@prisma/client";
import { prisma } from "../../config/prisma.js";

export type AdminDashboardStatusCounts = Record<RequestStatus, number>;

export interface AdminDashboardOverviewDto {
  total: number;
  counts: AdminDashboardStatusCounts;
}

const REQUEST_STATUSES: readonly RequestStatus[] = [
  RequestStatus.SUBMITTED,
  RequestStatus.UNDER_REVIEW,
  RequestStatus.APPROVED,
  RequestStatus.ASSIGNED,
  RequestStatus.IN_PROGRESS,
  RequestStatus.RESOLVED,
  RequestStatus.REJECTED,
  RequestStatus.CANCELLED
];

export async function getAdminDashboardOverview(): Promise<AdminDashboardOverviewDto> {
  const grouped = await prisma.maintenanceRequest.groupBy({
    by: ["status"],
    _count: {
      _all: true
    }
  });

  const counts = Object.fromEntries(
    REQUEST_STATUSES.map((status) => [status, 0])
  ) as AdminDashboardStatusCounts;

  let total = 0;
  for (const row of grouped) {
    if (row.status in counts) {
      counts[row.status] = row._count._all;
      total += row._count._all;
    }
  }

  return {
    total,
    counts
  };
}
