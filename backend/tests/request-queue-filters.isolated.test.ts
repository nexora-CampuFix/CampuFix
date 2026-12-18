import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import {
  AccountStatus,
  RequestStatus,
  UserProfile,
  UserRole
} from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { AppError } from "../src/middleware/errorHandler.js";
import { listRequestsQuerySchema } from "../src/modules/maintenance-requests/maintenance-request.schema.js";

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    findMany: vi.fn(),
    count: vi.fn()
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

function makeProfile(id: string, role: UserRole): UserProfile {
  const now = new Date("2026-12-18T00:00:00.000Z");
  return {
    id,
    authUserId: `auth-${id}`,
    email: `${role.toLowerCase()}@campufix.test`,
    displayName: `${role} User`,
    role,
    accountStatus: AccountStatus.ACTIVE,
    createdAt: now,
    updatedAt: now
  };
}

const adminProfile = makeProfile(
  "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  UserRole.ADMIN
);
const studentProfile = makeProfile(
  "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  UserRole.STUDENT
);
const technicianProfile = makeProfile(
  "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  UserRole.TECHNICIAN
);

const profilesByToken: Record<string, UserProfile> = {
  "admin-token": adminProfile,
  "student-token": studentProfile,
  "technician-token": technicianProfile
};

const profilesByAuthId = new Map<string, UserProfile>(
  Object.values(profilesByToken).map((profile) => [profile.authUserId, profile])
);

describe("GET /api/v1/requests search, sorting, and multi-status filtering (isolated)", () => {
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

    prismaMock.maintenanceRequest.findMany.mockResolvedValue([]);
    prismaMock.maintenanceRequest.count.mockResolvedValue(0);
  });

  describe("listRequestsQuerySchema", () => {
    it("defaults sortBy to createdAt and sortOrder to desc", () => {
      const parsed = listRequestsQuerySchema.parse({});
      expect(parsed.sortBy).toBe("createdAt");
      expect(parsed.sortOrder).toBe("desc");
      expect(parsed.status).toBeUndefined();
    });

    it("parses single, comma-separated, repeated, and deduplicated status filters", () => {
      expect(
        listRequestsQuerySchema.parse({ status: "SUBMITTED" }).status
      ).toEqual([RequestStatus.SUBMITTED]);

      expect(
        listRequestsQuerySchema.parse({ status: "SUBMITTED, UNDER_REVIEW" }).status
      ).toEqual([RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW]);

      expect(
        listRequestsQuerySchema.parse({
          status: ["SUBMITTED", "UNDER_REVIEW", "SUBMITTED"]
        }).status
      ).toEqual([RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW]);
    });

    it("rejects invalid status, empty status, and invalid sort values", () => {
      expect(listRequestsQuerySchema.safeParse({ status: "" }).success).toBe(false);
      expect(
        listRequestsQuerySchema.safeParse({ status: "SUBMITTED," }).success
      ).toBe(false);
      expect(
        listRequestsQuerySchema.safeParse({ status: "SUBMITTED,INVALID" }).success
      ).toBe(false);
      expect(
        listRequestsQuerySchema.safeParse({ sortBy: "title" }).success
      ).toBe(false);
      expect(
        listRequestsQuerySchema.safeParse({ sortOrder: "up" }).success
      ).toBe(false);
    });
  });

  describe("requestNumber search", () => {
    it("includes case-insensitive requestNumber search for ADMIN alongside title/description/location/requester", async () => {
      const res = await request(app)
        .get("/api/v1/requests")
        .query({ search: "CF-2026-000042" })
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.OR).toEqual(
        expect.arrayContaining([
          { requestNumber: { contains: "CF-2026-000042", mode: "insensitive" } },
          { title: { contains: "CF-2026-000042", mode: "insensitive" } },
          { requester: { displayName: { contains: "CF-2026-000042", mode: "insensitive" } } }
        ])
      );
    });

    it("includes requestNumber search for STUDENT scoped to requesterId", async () => {
      const res = await request(app)
        .get("/api/v1/requests")
        .query({ search: "000042" })
        .set("Authorization", "Bearer student-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.requesterId).toBe(studentProfile.id);
      expect(findManyArg.where.OR).toEqual(
        expect.arrayContaining([
          { requestNumber: { contains: "000042", mode: "insensitive" } }
        ])
      );
    });

    it("includes requestNumber search for TECHNICIAN scoped to assignedTechnicianId without requester fields", async () => {
      const res = await request(app)
        .get("/api/v1/requests")
        .query({ search: "cf-2026" })
        .set("Authorization", "Bearer technician-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.assignedTechnicianId).toBe(technicianProfile.id);
      expect(findManyArg.where.OR).toEqual(
        expect.arrayContaining([
          { requestNumber: { contains: "cf-2026", mode: "insensitive" } }
        ])
      );
      expect(JSON.stringify(findManyArg.where.OR)).not.toContain("requester");
    });
  });

  describe("multi-status filtering", () => {
    it("supports single status value", async () => {
      const res = await request(app)
        .get("/api/v1/requests?status=SUBMITTED")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.status).toBe(RequestStatus.SUBMITTED);
    });

    it("supports comma-separated statuses", async () => {
      const res = await request(app)
        .get("/api/v1/requests?status=SUBMITTED,UNDER_REVIEW")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.status).toEqual({
        in: [RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW]
      });
    });

    it("supports repeated status query parameters", async () => {
      const res = await request(app)
        .get("/api/v1/requests?status=ASSIGNED&status=IN_PROGRESS")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.where.status).toEqual({
        in: [RequestStatus.ASSIGNED, RequestStatus.IN_PROGRESS]
      });
    });

    it("rejects invalid status values with 400 VALIDATION_ERROR", async () => {
      const res = await request(app)
        .get("/api/v1/requests?status=SUBMITTED,CLOSED")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(prismaMock.maintenanceRequest.findMany).not.toHaveBeenCalled();
    });
  });

  describe("sorting", () => {
    it("defaults to newest-first (createdAt desc, id desc)", async () => {
      const res = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.orderBy).toEqual([{ createdAt: "desc" }, { id: "desc" }]);
    });

    it("supports oldest-first via sortBy=createdAt&sortOrder=asc", async () => {
      const res = await request(app)
        .get("/api/v1/requests?sortBy=createdAt&sortOrder=asc")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.orderBy).toEqual([{ createdAt: "asc" }, { id: "asc" }]);
    });

    it("sorts by priority desc (HIGH -> MEDIUM -> LOW, nulls last) with newest-first tie-breaker", async () => {
      const res = await request(app)
        .get("/api/v1/requests?sortBy=priority")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.orderBy).toEqual([
        { priority: { sort: "desc", nulls: "last" } },
        { createdAt: "desc" },
        { id: "desc" }
      ]);
    });

    it("sorts by priority asc (LOW -> MEDIUM -> HIGH, nulls last) with newest-first tie-breaker", async () => {
      const res = await request(app)
        .get("/api/v1/requests?sortBy=priority&sortOrder=asc")
        .set("Authorization", "Bearer admin-token");

      expect(res.status).toBe(200);
      const findManyArg = prismaMock.maintenanceRequest.findMany.mock.calls[0]?.[0];
      expect(findManyArg.orderBy).toEqual([
        { priority: { sort: "asc", nulls: "last" } },
        { createdAt: "desc" },
        { id: "desc" }
      ]);
    });

    it("rejects invalid sortBy or sortOrder with 400 VALIDATION_ERROR", async () => {
      const badField = await request(app)
        .get("/api/v1/requests?sortBy=requesterId")
        .set("Authorization", "Bearer admin-token");
      expect(badField.status).toBe(400);
      expect(badField.body.error.code).toBe("VALIDATION_ERROR");

      const badOrder = await request(app)
        .get("/api/v1/requests?sortBy=priority&sortOrder=random")
        .set("Authorization", "Bearer admin-token");
      expect(badOrder.status).toBe(400);
      expect(badOrder.body.error.code).toBe("VALIDATION_ERROR");

      expect(prismaMock.maintenanceRequest.findMany).not.toHaveBeenCalled();
    });
  });
});
