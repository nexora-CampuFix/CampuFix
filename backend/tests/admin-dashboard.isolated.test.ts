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

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    groupBy: vi.fn()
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
  const now = new Date("2026-12-16T00:00:00.000Z");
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

describe("GET /api/v1/admin/dashboard/overview (isolated)", () => {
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
  });

  it("rejects unauthenticated requests with 401 UNAUTHORIZED", async () => {
    const res = await request(app).get("/api/v1/admin/dashboard/overview");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
  });

  it("rejects STUDENT, STAFF, and TECHNICIAN roles with 403 FORBIDDEN", async () => {
    for (const token of ["student-token", "staff-token", "technician-token"]) {
      const res = await request(app)
        .get("/api/v1/admin/dashboard/overview")
        .set("Authorization", `Bearer ${token}`);

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN");
    }

    expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
  });

  it("rejects suspended ADMIN accounts with 403 ACCOUNT_SUSPENDED", async () => {
    const res = await request(app)
      .get("/api/v1/admin/dashboard/overview")
      .set("Authorization", "Bearer suspended-admin-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
    expect(prismaMock.maintenanceRequest.groupBy).not.toHaveBeenCalled();
  });

  it("returns zeroed counts across all RequestStatus values when no requests exist", async () => {
    prismaMock.maintenanceRequest.groupBy.mockResolvedValue([]);

    const res = await request(app)
      .get("/api/v1/admin/dashboard/overview")
      .set("Authorization", "Bearer admin-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        overview: {
          total: 0,
          counts: {
            SUBMITTED: 0,
            UNDER_REVIEW: 0,
            APPROVED: 0,
            ASSIGNED: 0,
            IN_PROGRESS: 0,
            RESOLVED: 0,
            REJECTED: 0,
            CANCELLED: 0
          }
        }
      }
    });
    expect(res.body.data.overview.counts).not.toHaveProperty("CLOSED");
    expect(prismaMock.maintenanceRequest.groupBy).toHaveBeenCalledWith({
      by: ["status"],
      _count: {
        _all: true
      }
    });
  });

  it("returns accurate request counts grouped by status and summed total for ADMIN", async () => {
    prismaMock.maintenanceRequest.groupBy.mockResolvedValue([
      { status: RequestStatus.SUBMITTED, _count: { _all: 5 } },
      { status: RequestStatus.UNDER_REVIEW, _count: { _all: 3 } },
      { status: RequestStatus.ASSIGNED, _count: { _all: 4 } },
      { status: RequestStatus.IN_PROGRESS, _count: { _all: 2 } },
      { status: RequestStatus.RESOLVED, _count: { _all: 11 } },
      { status: RequestStatus.CANCELLED, _count: { _all: 1 } }
    ]);

    const res = await request(app)
      .get("/api/v1/admin/dashboard/overview")
      .set("Authorization", "Bearer admin-token");

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      data: {
        overview: {
          total: 26,
          counts: {
            SUBMITTED: 5,
            UNDER_REVIEW: 3,
            APPROVED: 0,
            ASSIGNED: 4,
            IN_PROGRESS: 2,
            RESOLVED: 11,
            REJECTED: 0,
            CANCELLED: 1
          }
        }
      }
    });
  });
});
