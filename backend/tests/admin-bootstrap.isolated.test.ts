import { describe, it, expect, beforeEach, vi } from "vitest";
import { AccountStatus, UserRole } from "@prisma/client";

// Isolated in-memory fixtures — NEVER touches live Supabase or PostgreSQL.
interface MockAuthUser {
  id: string;
  email: string;
  email_confirm: boolean;
  user_metadata: Record<string, unknown>;
}

interface MockUserProfile {
  id: string;
  authUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  accountStatus: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

interface MockAuditLog {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}

const state = vi.hoisted(() => ({
  authUsers: new Map<string, MockAuthUser>(),
  profiles: new Map<string, MockUserProfile>(),
  auditLogs: [] as MockAuditLog[],
  nextAuthSeq: 1,
  nextProfileSeq: 1,
  failNextProfileCreate: false,
  failNextAuditLog: false
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    userProfile: {
      findFirst: vi.fn(async ({ where }: { where: { role?: UserRole } }) => {
        for (const p of state.profiles.values()) {
          if (!where.role || p.role === where.role) {
            return p;
          }
        }
        return null;
      }),
      findUnique: vi.fn(async ({ where }: { where: { email?: string; authUserId?: string } }) => {
        for (const p of state.profiles.values()) {
          if (where.email && p.email === where.email) return p;
          if (where.authUserId && p.authUserId === where.authUserId) return p;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: { data: Omit<MockUserProfile, "id" | "createdAt" | "updatedAt"> }) => {
        if (state.failNextProfileCreate) {
          state.failNextProfileCreate = false;
          throw new Error("Simulated Prisma userProfile.create failure");
        }
        for (const existing of state.profiles.values()) {
          if (existing.email === data.email || existing.authUserId === data.authUserId) {
            const err = new Error("Unique constraint failed") as Error & { code?: string };
            err.code = "P2002";
            throw err;
          }
        }
        const now = new Date();
        const created: MockUserProfile = {
          id: `profile-${state.nextProfileSeq++}`,
          ...data,
          createdAt: now,
          updatedAt: now
        };
        state.profiles.set(created.id, created);
        return created;
      })
    }
  }
}));

vi.mock("../src/config/supabase.js", () => ({
  getSupabaseAdminClient: vi.fn(() => ({
    auth: {
      admin: {
        createUser: vi.fn(
          async (input: {
            email: string;
            password: string;
            email_confirm: boolean;
            user_metadata: Record<string, unknown>;
          }) => {
            for (const u of state.authUsers.values()) {
              if (u.email === input.email) {
                return {
                  data: { user: null },
                  error: { message: "A user with this email address has already been registered" }
                };
              }
            }
            const user: MockAuthUser = {
              id: `auth-${state.nextAuthSeq++}`,
              email: input.email,
              email_confirm: input.email_confirm,
              user_metadata: input.user_metadata
            };
            state.authUsers.set(user.id, user);
            return { data: { user }, error: null };
          }
        ),
        deleteUser: vi.fn(async (id: string) => {
          state.authUsers.delete(id);
          return { data: {}, error: null };
        })
      }
    }
  }))
}));

vi.mock("../src/modules/audit/audit.service.js", () => ({
  recordAuditLog: vi.fn(async (entry: MockAuditLog) => {
    if (state.failNextAuditLog) {
      state.failNextAuditLog = false;
      throw new Error("Simulated AuditLog write failure");
    }
    state.auditLogs.push(entry);
  })
}));

import { seedInitialAdmin, AdminSeedError } from "../src/modules/admin/admin-seed.service.js";

const VALID_CONFIG = {
  email: "admin.bootstrap@campufix.test",
  password: "StrongAdminPassword!2026",
  displayName: "Initial Admin",
  configuredSecret: "super-secret-bootstrap-token-16plus",
  providedSecret: "super-secret-bootstrap-token-16plus"
};

describe("SCRUM-54 Isolated Admin Bootstrap Verification", () => {
  beforeEach(() => {
    state.authUsers.clear();
    state.profiles.clear();
    state.auditLogs.length = 0;
    state.nextAuthSeq = 1;
    state.nextProfileSeq = 1;
    state.failNextProfileCreate = false;
    state.failNextAuditLog = false;
  });

  it("1. Idempotency: first run creates exactly one ADMIN and re-runs return ALREADY_EXISTS", async () => {
    const first = await seedInitialAdmin(VALID_CONFIG);
    const second = await seedInitialAdmin(VALID_CONFIG);
    const third = await seedInitialAdmin(VALID_CONFIG);

    expect(first).toBe("CREATED");
    expect(second).toBe("ALREADY_EXISTS");
    expect(third).toBe("ALREADY_EXISTS");
    expect(state.authUsers.size).toBe(1);
    expect(state.profiles.size).toBe(1);
    expect(state.auditLogs).toHaveLength(1);
    expect(state.auditLogs[0]?.action).toBe("ADMIN_SEEDED");

    const [profile] = Array.from(state.profiles.values());
    expect(profile?.role).toBe(UserRole.ADMIN);
    expect(profile?.accountStatus).toBe(AccountStatus.ACTIVE);
  });

  it("2. Concurrency: simultaneous invocations never create duplicate ADMIN profiles or orphan Auth users", async () => {
    const results = await Promise.allSettled([
      seedInitialAdmin(VALID_CONFIG),
      seedInitialAdmin(VALID_CONFIG)
    ]);

    const fulfilled = results.filter(
      (r): r is PromiseFulfilledResult<"CREATED" | "ALREADY_EXISTS"> => r.status === "fulfilled"
    );
    expect(fulfilled.some((r) => r.value === "CREATED")).toBe(true);
    expect(state.profiles.size).toBe(1);
    expect(state.authUsers.size).toBe(1);
  });

  it("3. Partial failure recovery: rolls back Supabase Auth user if Prisma create fails, allowing clean retry", async () => {
    state.failNextProfileCreate = true;

    await expect(seedInitialAdmin(VALID_CONFIG)).rejects.toThrow(
      "Simulated Prisma userProfile.create failure"
    );

    // Compensation deleted the orphaned Supabase Auth user
    expect(state.authUsers.size).toBe(0);
    expect(state.profiles.size).toBe(0);

    // Subsequent retry succeeds cleanly
    const retryOutcome = await seedInitialAdmin(VALID_CONFIG);
    expect(retryOutcome).toBe("CREATED");
    expect(state.authUsers.size).toBe(1);
    expect(state.profiles.size).toBe(1);
  });

  it("4. Security guards: rejects missing/mismatched secret and never promotes existing non-admin", async () => {
    await expect(
      seedInitialAdmin({ ...VALID_CONFIG, providedSecret: "wrong-secret" })
    ).rejects.toBeInstanceOf(AdminSeedError);

    state.profiles.set("existing-student", {
      id: "existing-student",
      authUserId: "auth-existing",
      email: VALID_CONFIG.email,
      displayName: "Existing Student",
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.ACTIVE,
      createdAt: new Date(),
      updatedAt: new Date()
    });

    await expect(seedInitialAdmin(VALID_CONFIG)).rejects.toThrow(
      "already exists and is not an administrator"
    );
    expect(state.profiles.get("existing-student")?.role).toBe(UserRole.STUDENT);
  });
});
