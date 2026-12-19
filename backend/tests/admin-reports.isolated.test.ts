import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import {
  AccountStatus,
  RequestPriority,
  RequestStatus,
  UserProfile,
  UserRole
} from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { AppError } from "../src/middleware/errorHandler.js";

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    groupBy: vi.fn(),
    findMany: vi.fn()
  },
  requestStatusHistory: {
    findMany: vi.fn()
  },
  maintenanceCategory: {
    findUnique: vi.fn(),
    findMany: vi.fn()
  },
  campus: {
    findUnique: vi.fn(),
    findMany: vi.fn()
  },
  block: {
    findUnique: vi.fn(),
    findMany: vi.fn()
  },
  userProfile: {
    findUnique: vi.fn()
  }
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: prismaMock
}));

import { createApp } from "../src/app.js";
import {
  resetTokenVerifier,
  setTokenVerifier
} from "../src/modules/auth/auth.service.js";
import { resetAllRateLimiters } from "../src/middleware/rateLimiter.js";

const app = createApp();

function makeProfile(
  id: string,
  role: UserRole,
  accountStatus: AccountStatus = AccountStatus.ACTIVE
): UserProfile {
  const now = new Date("2026-12-19T00:00:00.000Z");
  return {
    id,
    authUserId: `auth-${id}`,
    email: `${role.toLowerCase()}@campufix.test`,
    displayName: `${role} User`,
    role,
    accountStatus,
    createdAt: now,
    updatedAt: now
  };
}

const adminProfile = makeProfile(
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  UserRole.ADMIN
);
const suspendedAdminProfile = makeProfile(
  "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  UserRole.ADMIN,
  AccountStatus.SUSPENDED
);
const studentProfile = makeProfile(
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  UserRole.STUDENT
);
const staffProfile = makeProfile(
  "abababab-abab-4aba-8aba-abababababab",
  UserRole.STAFF
);
const technicianProfile = makeProfile(
  "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  UserRole.TECHNICIAN
);

const profilesByToken: Record<string, UserProfile> = {
  "admin-token": adminProfile,
  "suspended-admin-token": suspendedAdminProfile,
  "student-token": studentProfile,
  "staff-token": staffProfile,
  "technician-token": technicianProfile
};

const profilesByAuthId = new Map<string, UserProfile>(
  Object.values(profilesByToken).map((profile) => [profile.authUserId, profile])
);

const CAT_ELECTRICAL = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Electrical & Lighting",
  isActive: true
};
const CAT_PLUMBING = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "Plumbing & Water",
  isActive: true
};
const CAT_LEGACY = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Legacy Category",
  isActive: false
};

const CAMPUS_ENG = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Engineering Faculty Campus",
  code: "ENG",
  isActive: true
};
const CAMPUS_MAIN = {
  id: "55555555-5555-4555-8555-555555555555",
  name: "Main Campus",
  code: "MAIN",
  isActive: true
};

const BLOCK_ENG_A = {
  id: "66666666-6666-4666-8666-666666666666",
  campusId: CAMPUS_ENG.id,
  name: "Engineering Block A",
  isActive: true
};
const BLOCK_ENG_B = {
  id: "77777777-7777-4777-8777-777777777777",
  campusId: CAMPUS_ENG.id,
  name: "Engineering Block B",
  isActive: true
};
const BLOCK_MAIN_C = {
  id: "88888888-8888-4888-8888-888888888888",
  campusId: CAMPUS_MAIN.id,
  name: "Main Library",
  isActive: true
};

describe("GET /api/v1/admin/reports (isolated)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetAllRateLimiters();
    resetTokenVerifier();

    setTokenVerifier({
      verifyToken: async (token: string) => {
        const profile = profilesByToken[token];
        if (!profile) {
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
        }
        return {
          id: profile.authUserId,
          email: profile.email
        } as User;
      }
    });

    prismaMock.userProfile.findUnique.mockImplementation(
      async (args: { where: { authUserId?: string } }) => {
        if (args.where.authUserId) {
          return profilesByAuthId.get(args.where.authUserId) ?? null;
        }
        return null;
      }
    );

    prismaMock.maintenanceRequest.groupBy.mockResolvedValue([]);
    prismaMock.maintenanceRequest.findMany.mockResolvedValue([]);
    prismaMock.requestStatusHistory.findMany.mockResolvedValue([]);
    prismaMock.maintenanceCategory.findMany.mockResolvedValue([
      CAT_ELECTRICAL,
      CAT_PLUMBING
    ]);
    prismaMock.campus.findMany.mockResolvedValue([CAMPUS_ENG, CAMPUS_MAIN]);
    prismaMock.block.findMany.mockResolvedValue([
      BLOCK_ENG_A,
      BLOCK_ENG_B,
      BLOCK_MAIN_C
    ]);
    prismaMock.maintenanceCategory.findUnique.mockResolvedValue(null);
    prismaMock.campus.findUnique.mockResolvedValue(null);
    prismaMock.block.findUnique.mockResolvedValue(null);
  });

  describe("1. Authorization & RBAC", () => {
    it("rejects unauthenticated requests with 401 UNAUTHORIZED", async () => {
      const res = await request(app).get("/api/v1/admin/reports");

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });

    it("rejects STUDENT, STAFF, and TECHNICIAN roles with 403 FORBIDDEN", async () => {
      for (const token of ["student-token", "staff-token", "technician-token"]) {
        const res = await request(app)
          .get("/api/v1/admin/reports")
          .set("Authorization", `Bearer ${token}`);

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }

      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });

    it("rejects suspended ADMIN accounts with 403 ACCOUNT_SUSPENDED", async () => {
      const res = await request(app)
        .get("/api/v1/admin/reports")
        .set("Authorization", "Bearer suspended-admin-token");

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });
  });

  describe("2. Filter & Relationship Validation", () => {
    it("rejects invalid calendar dates and reversed date ranges with 400 VALIDATION_ERROR", async () => {
      const impossibleDate = await request(app)
        .get("/api/v1/admin/reports?startDate=2026-02-30")
        .set("Authorization", "Bearer admin-token");
      expect(impossibleDate.status).toBe(400);
      expect(impossibleDate.body.error.code).toBe("VALIDATION_ERROR");

      const badFormat = await request(app)
        .get("/api/v1/admin/reports?endDate=19-12-2026")
        .set("Authorization", "Bearer admin-token");
      expect(badFormat.status).toBe(400);
      expect(badFormat.body.error.code).toBe("VALIDATION_ERROR");

      const reversedRange = await request(app)
        .get("/api/v1/admin/reports?startDate=2026-12-19&endDate=2026-12-01")
        .set("Authorization", "Bearer admin-token");
      expect(reversedRange.status).toBe(400);
      expect(reversedRange.body.error.code).toBe("VALIDATION_ERROR");

      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });

    it("rejects unsupported status, priority, and granularity values with 400 VALIDATION_ERROR", async () => {
      for (const qs of [
        "status=PENDING",
        "status=SUBMITTED,CLOSED",
        "priority=URGENT",
        "priority=CRITICAL",
        "granularity=month",
        "categoryId=not-a-uuid",
        "campusId=not-a-uuid",
        "blockId=not-a-uuid"
      ]) {
        const res = await request(app)
          .get(`/api/v1/admin/reports?${qs}`)
          .set("Authorization", "Bearer admin-token");
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }

      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });

    it("rejects nonexistent categoryId with 400 INVALID_CATEGORY", async () => {
      const res = await request(app)
        .get(`/api/v1/admin/reports?categoryId=${CAT_ELECTRICAL.id}`)
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("INVALID_CATEGORY");
      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });

    it("rejects nonexistent campusId/blockId and incompatible campusId+blockId with 400 INVALID_LOCATION_HIERARCHY", async () => {
      const unknownCampus = await request(app)
        .get(`/api/v1/admin/reports?campusId=${CAMPUS_ENG.id}`)
        .set("Authorization", "Bearer admin-token");
      expect(unknownCampus.status).toBe(400);
      expect(unknownCampus.body.error.code).toBe("INVALID_LOCATION_HIERARCHY");

      // Campus ENG + Block belonging to Main Campus -> incompatible!
      prismaMock.campus.findUnique.mockResolvedValueOnce(CAMPUS_ENG);
      prismaMock.block.findUnique.mockResolvedValueOnce(BLOCK_MAIN_C);

      const mismatched = await request(app)
        .get(
          `/api/v1/admin/reports?campusId=${CAMPUS_ENG.id}&blockId=${BLOCK_MAIN_C.id}`
        )
        .set("Authorization", "Bearer admin-token");
      expect(mismatched.status).toBe(400);
      expect(mismatched.body.error.code).toBe("INVALID_LOCATION_HIERARCHY");
      expect(mismatched.body.error.message).toMatch(/does not belong/i);
      expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
    });
  });

  describe("3. Persisted Aggregations, Zero States, and Non-Disclosure", () => {
    it("returns truthful zero/empty report when no maintenance requests match", async () => {
      const res = await request(app)
        .get("/api/v1/admin/reports")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const { report } = res.body.data;
      expect(report.total).toBe(0);
      expect(report.resolutionSummary).toEqual({
        resolved: 0,
        unresolved: 0,
        rejected: 0,
        cancelled: 0
      });
      expect(report.byStatus).toEqual({
        SUBMITTED: 0,
        UNDER_REVIEW: 0,
        APPROVED: 0,
        ASSIGNED: 0,
        IN_PROGRESS: 0,
        RESOLVED: 0,
        REJECTED: 0,
        CANCELLED: 0
      });
      expect(report.byStatus).not.toHaveProperty("PENDING");
      expect(report.byStatus).not.toHaveProperty("CLOSED");
      expect(report.byPriority).toEqual({
        LOW: 0,
        MEDIUM: 0,
        HIGH: 0,
        unassigned: 0
      });
      expect(report.byCategory).toEqual([
        {
          categoryId: CAT_ELECTRICAL.id,
          categoryName: CAT_ELECTRICAL.name,
          isActive: true,
          count: 0
        },
        {
          categoryId: CAT_PLUMBING.id,
          categoryName: CAT_PLUMBING.name,
          isActive: true,
          count: 0
        }
      ]);
      expect(report.activity).toEqual({
        granularity: "day",
        series: []
      });
    });

    it("computes consistent totals, resolutionSummary, status/category/priority/location breakdowns, and daily activity", async () => {
      prismaMock.maintenanceRequest.groupBy.mockImplementation(
        async (args: { by: string[] }) => {
          const key = args.by.join(",");
          if (key === "status") {
            return [
              { status: RequestStatus.SUBMITTED, _count: { _all: 2 } },
              { status: RequestStatus.UNDER_REVIEW, _count: { _all: 1 } },
              { status: RequestStatus.APPROVED, _count: { _all: 1 } },
              { status: RequestStatus.ASSIGNED, _count: { _all: 2 } },
              { status: RequestStatus.IN_PROGRESS, _count: { _all: 1 } },
              { status: RequestStatus.RESOLVED, _count: { _all: 4 } },
              { status: RequestStatus.REJECTED, _count: { _all: 1 } },
              { status: RequestStatus.CANCELLED, _count: { _all: 2 } }
            ];
          }
          if (key === "categoryId") {
            return [
              { categoryId: CAT_ELECTRICAL.id, _count: { _all: 11 } },
              // CAT_PLUMBING intentionally has 0 matching requests!
              { categoryId: CAT_LEGACY.id, _count: { _all: 3 } }
            ];
          }
          if (key === "priority") {
            return [
              { priority: RequestPriority.LOW, _count: { _all: 3 } },
              { priority: RequestPriority.MEDIUM, _count: { _all: 7 } },
              { priority: RequestPriority.HIGH, _count: { _all: 4 } }
            ];
          }
          if (key === "campusId,blockId") {
            return [
              {
                campusId: CAMPUS_ENG.id,
                blockId: BLOCK_ENG_A.id,
                _count: { _all: 9 }
              },
              {
                campusId: CAMPUS_ENG.id,
                blockId: null,
                _count: { _all: 2 }
              },
              {
                campusId: CAMPUS_MAIN.id,
                blockId: BLOCK_MAIN_C.id,
                _count: { _all: 3 }
              }
            ];
          }
          return [];
        }
      );

      prismaMock.maintenanceCategory.findMany.mockResolvedValue([
        CAT_ELECTRICAL,
        CAT_LEGACY,
        CAT_PLUMBING
      ]);

      prismaMock.maintenanceRequest.findMany.mockResolvedValue([
        { createdAt: new Date("2026-12-10T09:15:00.000Z") },
        { createdAt: new Date("2026-12-10T14:30:00.000Z") },
        { createdAt: new Date("2026-12-12T11:00:00.000Z") }
      ]);

      prismaMock.requestStatusHistory.findMany.mockResolvedValue([
        {
          newStatus: RequestStatus.SUBMITTED,
          createdAt: new Date("2026-12-10T09:15:00.000Z")
        },
        {
          newStatus: RequestStatus.RESOLVED,
          createdAt: new Date("2026-12-12T16:45:00.000Z")
        }
      ]);

      const res = await request(app)
        .get("/api/v1/admin/reports?startDate=2026-12-10&endDate=2026-12-12")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const { report } = res.body.data;

      // Total = 2+1+1+2+1+4+1+2 = 14
      expect(report.total).toBe(14);

      // Explicit resolved / unresolved / rejected / cancelled grouping
      expect(report.resolutionSummary).toEqual({
        resolved: 4,
        unresolved: 7, // SUBMITTED(2) + UNDER_REVIEW(1) + APPROVED(1) + ASSIGNED(2) + IN_PROGRESS(1)
        rejected: 1,
        cancelled: 2
      });
      expect(
        report.resolutionSummary.resolved +
          report.resolutionSummary.unresolved +
          report.resolutionSummary.rejected +
          report.resolutionSummary.cancelled
      ).toBe(report.total);

      // Categories include zero-count active category (Plumbing) and matched historical inactive category
      expect(report.byCategory).toEqual([
        {
          categoryId: CAT_ELECTRICAL.id,
          categoryName: CAT_ELECTRICAL.name,
          isActive: true,
          count: 11
        },
        {
          categoryId: CAT_LEGACY.id,
          categoryName: CAT_LEGACY.name,
          isActive: false,
          count: 3
        },
        {
          categoryId: CAT_PLUMBING.id,
          categoryName: CAT_PLUMBING.name,
          isActive: true,
          count: 0
        }
      ]);

      expect(report.byPriority).toEqual({
        LOW: 3,
        MEDIUM: 7,
        HIGH: 4,
        unassigned: 0
      });

      // Campuses & buildings: ENG has Block A (9), Block B (0), null block (2) -> total 11; MAIN has Library (3)
      expect(report.byLocation).toEqual([
        {
          campusId: CAMPUS_ENG.id,
          campusName: CAMPUS_ENG.name,
          campusCode: CAMPUS_ENG.code,
          isActive: true,
          count: 11,
          buildings: [
            {
              blockId: BLOCK_ENG_A.id,
              blockName: BLOCK_ENG_A.name,
              isActive: true,
              count: 9
            },
            {
              blockId: BLOCK_ENG_B.id,
              blockName: BLOCK_ENG_B.name,
              isActive: true,
              count: 0
            },
            {
              blockId: null,
              blockName: null,
              isActive: null,
              count: 2
            }
          ]
        },
        {
          campusId: CAMPUS_MAIN.id,
          campusName: CAMPUS_MAIN.name,
          campusCode: CAMPUS_MAIN.code,
          isActive: true,
          count: 3,
          buildings: [
            {
              blockId: BLOCK_MAIN_C.id,
              blockName: BLOCK_MAIN_C.name,
              isActive: true,
              count: 3
            }
          ]
        }
      ]);

      // Continuous daily activity series over 2026-12-10..2026-12-12 (including zero-activity 2026-12-11)
      expect(report.activity.granularity).toBe("day");
      expect(report.activity.series).toHaveLength(3);
      expect(report.activity.series[0]).toMatchObject({
        bucketStart: "2026-12-10",
        bucketEnd: "2026-12-10",
        submittedCount: 2,
        totalLifecycleEvents: 1
      });
      expect(report.activity.series[0].lifecycleEvents.SUBMITTED).toBe(1);
      expect(report.activity.series[1]).toMatchObject({
        bucketStart: "2026-12-11",
        bucketEnd: "2026-12-11",
        submittedCount: 0,
        totalLifecycleEvents: 0
      });
      expect(report.activity.series[2]).toMatchObject({
        bucketStart: "2026-12-12",
        bucketEnd: "2026-12-12",
        submittedCount: 1,
        totalLifecycleEvents: 1
      });
      expect(report.activity.series[2].lifecycleEvents.RESOLVED).toBe(1);

      // Privacy & minimal select verification: never selects requester PII or attachments
      const reqFindManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(reqFindManyArg.select).toEqual({ createdAt: true });
      const histFindManyArg = prismaMock.requestStatusHistory.findMany.mock.calls[0]?.[0];
      expect(histFindManyArg.select).toEqual({ newStatus: true, createdAt: true });

      const serialized = JSON.stringify(res.body);
      expect(serialized).not.toContain("requester");
      expect(serialized).not.toContain("email");
      expect(serialized).not.toContain("attachments");
      expect(serialized).not.toContain("resolutionNotes");
    });

    it("applies combined filters consistently across all queries and supports weekly granularity", async () => {
      prismaMock.maintenanceCategory.findUnique.mockResolvedValueOnce(CAT_ELECTRICAL);
      prismaMock.campus.findUnique.mockResolvedValueOnce(CAMPUS_ENG);
      prismaMock.block.findUnique.mockResolvedValueOnce(BLOCK_ENG_A);
      prismaMock.campus.findMany.mockResolvedValueOnce([CAMPUS_ENG]);

      prismaMock.maintenanceRequest.findMany.mockResolvedValueOnce([
        // 2026-12-09 is Wednesday -> ISO week 2026-12-07 (Mon) .. 2026-12-13 (Sun)
        { createdAt: new Date("2026-12-09T10:00:00.000Z") },
        // 2026-12-14 is Monday -> ISO week 2026-12-14 (Mon) .. 2026-12-20 (Sun)
        { createdAt: new Date("2026-12-14T15:00:00.000Z") }
      ]);

      const res = await request(app)
        .get(
          `/api/v1/admin/reports?startDate=2026-12-07&endDate=2026-12-18&status=SUBMITTED,UNDER_REVIEW&priority=HIGH&categoryId=${CAT_ELECTRICAL.id}&campusId=${CAMPUS_ENG.id}&blockId=${BLOCK_ENG_A.id}&granularity=week`
        )
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const { report } = res.body.data;

      expect(report.appliedFilters).toEqual({
        startDate: "2026-12-07T00:00:00.000Z",
        endDate: "2026-12-18T23:59:59.999Z",
        statuses: [RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW],
        priorities: [RequestPriority.HIGH],
        categoryId: CAT_ELECTRICAL.id,
        categoryName: CAT_ELECTRICAL.name,
        campusId: CAMPUS_ENG.id,
        campusName: CAMPUS_ENG.name,
        blockId: BLOCK_ENG_A.id,
        blockName: BLOCK_ENG_A.name,
        granularity: "week"
      });

      const expectedWhere = {
        createdAt: {
          gte: new Date("2026-12-07T00:00:00.000Z"),
          lte: new Date("2026-12-18T23:59:59.999Z")
        },
        status: {
          in: [RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW]
        },
        priority: RequestPriority.HIGH,
        categoryId: CAT_ELECTRICAL.id,
        campusId: CAMPUS_ENG.id,
        blockId: BLOCK_ENG_A.id
      };

      // Every groupBy and submission findMany uses the exact same filtered where
      for (const call of prismaMock.maintenanceRequest.groupBy.mock.calls) {
        expect(call[0].where).toEqual(expectedWhere);
      }
      expect(prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0].where).toEqual(
        expectedWhere
      );
      expect(
        prismaMock.requestStatusHistory.findMany.mock.calls[0]?.[0].where
      ).toEqual({
        request: expectedWhere,
        createdAt: expectedWhere.createdAt
      });

      // Weekly buckets
      expect(report.activity.granularity).toBe("week");
      expect(report.activity.series).toHaveLength(2);
      expect(report.activity.series[0]).toMatchObject({
        bucketStart: "2026-12-07",
        bucketEnd: "2026-12-13",
        submittedCount: 1
      });
      expect(report.activity.series[1]).toMatchObject({
        bucketStart: "2026-12-14",
        bucketEnd: "2026-12-20",
        submittedCount: 1
      });
    });
  });
});
