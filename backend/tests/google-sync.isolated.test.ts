import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { AccountStatus, UserRole } from "@prisma/client";
import type { User } from "@supabase/supabase-js";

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

const state = vi.hoisted(() => ({
  profiles: new Map<string, MockUserProfile>(),
  nextProfileSeq: 1,
  adminGetUserMock: vi.fn(),
  clientGetUserMock: vi.fn(),
  signInWithPasswordMock: vi.fn(),
  resetPasswordForEmailMock: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    userProfile: {
      findUnique: vi.fn(
        async ({ where }: { where: { id?: string; email?: string; authUserId?: string } }) => {
          for (const p of state.profiles.values()) {
            if (where.id && p.id === where.id) return p;
            if (where.email && p.email === where.email) return p;
            if (where.authUserId && p.authUserId === where.authUserId) return p;
          }
          return null;
        }
      ),
      create: vi.fn(
        async ({
          data
        }: {
          data: Omit<MockUserProfile, "id" | "createdAt" | "updatedAt">;
        }) => {
          const now = new Date();
          const created: MockUserProfile = {
            id: `profile-${state.nextProfileSeq++}`,
            ...data,
            createdAt: now,
            updatedAt: now
          };
          state.profiles.set(created.id, created);
          return created;
        }
      ),
      update: vi.fn(
        async ({
          where,
          data
        }: {
          where: { id: string };
          data: Partial<MockUserProfile>;
        }) => {
          const existing = state.profiles.get(where.id);
          if (!existing) {
            throw new Error("Profile not found");
          }
          const updated: MockUserProfile = {
            ...existing,
            ...data,
            updatedAt: new Date()
          };
          state.profiles.set(where.id, updated);
          return updated;
        }
      )
    }
  }
}));

vi.mock("../src/config/supabase.js", () => ({
  getSupabaseAdminClient: () => ({
    auth: {
      getUser: state.adminGetUserMock
    }
  }),
  getSupabaseClient: () => ({
    auth: {
      getUser: state.clientGetUserMock,
      signInWithPassword: state.signInWithPasswordMock,
      resetPasswordForEmail: state.resetPasswordForEmailMock
    }
  })
}));

import { createApp } from "../src/app.js";
import {
  resetAdminTokenVerifier,
  resetTokenVerifier
} from "../src/modules/auth/auth.service.js";

const app = createApp();

function makeSupabaseUser(
  overrides: { [K in keyof User]?: User[K] | undefined } = {}
): User {
  return {
    id: "supabase-google-uid-1",
    email: "google.student@campufix.edu",
    email_confirmed_at: new Date().toISOString(),
    app_metadata: { provider: "google", providers: ["google"] },
    user_metadata: {
      full_name: "Ada Lovelace"
    },
    aud: "authenticated",
    created_at: new Date().toISOString(),
    ...overrides
  } as User;
}

describe("CampuFix - Google OAuth Sync & Password Recovery Compatibility (Isolated)", () => {
  beforeEach(() => {
    state.profiles.clear();
    state.nextProfileSeq = 1;
    state.adminGetUserMock.mockReset();
    state.clientGetUserMock.mockReset();
    state.signInWithPasswordMock.mockReset();
    state.resetPasswordForEmailMock.mockReset();
    resetAdminTokenVerifier();
    resetTokenVerifier();
  });

  afterEach(() => {
    resetAdminTokenVerifier();
    resetTokenVerifier();
  });

  it("rejects missing or malformed Authorization headers with 401 UNAUTHORIZED", async () => {
    const missingRes = await request(app).post("/api/v1/auth/google-sync");
    expect(missingRes.status).toBe(401);
    expect(missingRes.body.error.code).toBe("UNAUTHORIZED");

    const malformedRes = await request(app)
      .post("/api/auth/google-sync")
      .set("Authorization", "Token abc123");
    expect(malformedRes.status).toBe(401);
    expect(malformedRes.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects invalid/expired Supabase tokens with 401 UNAUTHORIZED", async () => {
    state.adminGetUserMock.mockResolvedValue({
      data: { user: null },
      error: { message: "JWT expired" }
    });

    const res = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer expired-token");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
    expect(state.adminGetUserMock).toHaveBeenCalledWith("expired-token");
  });

  it("rejects verified users with missing email with 401 UNAUTHORIZED", async () => {
    state.adminGetUserMock.mockResolvedValue({
      data: { user: makeSupabaseUser({ email: undefined }) },
      error: null
    });

    const res = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer no-email-token");

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe("UNAUTHORIZED");
  });

  it("creates a new STUDENT profile on first Google OAuth sync via both /api/v1/auth/google-sync and /api/auth/google-sync", async () => {
    const googleUser = makeSupabaseUser({
      id: "google-uid-new-1",
      email: "  New.Student@CampuFix.Edu ",
      user_metadata: {
        full_name: "Ada Lovelace",
        role: "ADMIN" // Must be ignored
      }
    });

    state.adminGetUserMock.mockResolvedValue({
      data: { user: googleUser },
      error: null
    });

    const res = await request(app)
      .post("/api/auth/google-sync")
      .set("Authorization", "Bearer valid-google-token");

    expect(res.status).toBe(200);
    expect(res.body.data.profile).toMatchObject({
      authUserId: "google-uid-new-1",
      email: "new.student@campufix.edu",
      displayName: "Ada Lovelace",
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.ACTIVE
    });
    expect(res.body.data.user).toEqual(res.body.data.profile);
    expect(state.profiles.size).toBe(1);
  });

  it("falls back to user_metadata.name and email prefix when full_name is absent", async () => {
    state.adminGetUserMock.mockResolvedValueOnce({
      data: {
        user: makeSupabaseUser({
          id: "google-uid-name-fallback",
          email: "grace@campufix.edu",
          user_metadata: { name: "Grace Hopper" }
        })
      },
      error: null
    });

    const res1 = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer token-1");
    expect(res1.status).toBe(200);
    expect(res1.body.data.profile.displayName).toBe("Grace Hopper");

    state.adminGetUserMock.mockResolvedValueOnce({
      data: {
        user: makeSupabaseUser({
          id: "google-uid-prefix-fallback",
          email: "alan.turing@campufix.edu",
          user_metadata: {}
        })
      },
      error: null
    });

    const res2 = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer token-2");
    expect(res2.status).toBe(200);
    expect(res2.body.data.profile.displayName).toBe("alan.turing");
  });

  it("updates displayName on repeat sync without overwriting an elevated ADMIN role", async () => {
    const now = new Date();
    state.profiles.set("profile-admin", {
      id: "profile-admin",
      authUserId: "google-uid-admin",
      email: "admin@campufix.edu",
      displayName: "Old Name",
      role: UserRole.ADMIN,
      accountStatus: AccountStatus.ACTIVE,
      createdAt: now,
      updatedAt: now
    });

    state.adminGetUserMock.mockResolvedValue({
      data: {
        user: makeSupabaseUser({
          id: "google-uid-admin",
          email: "admin@campufix.edu",
          user_metadata: { full_name: "Updated Admin Name" }
        })
      },
      error: null
    });

    const res = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer admin-google-token");

    expect(res.status).toBe(200);
    expect(res.body.data.profile.displayName).toBe("Updated Admin Name");
    expect(res.body.data.profile.role).toBe(UserRole.ADMIN);
  });

  it("rejects suspended accounts with 403 ACCOUNT_SUSPENDED", async () => {
    const now = new Date();
    state.profiles.set("profile-suspended", {
      id: "profile-suspended",
      authUserId: "google-uid-suspended",
      email: "suspended@campufix.edu",
      displayName: "Suspended Student",
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.SUSPENDED,
      createdAt: now,
      updatedAt: now
    });

    state.adminGetUserMock.mockResolvedValue({
      data: {
        user: makeSupabaseUser({
          id: "google-uid-suspended",
          email: "suspended@campufix.edu"
        })
      },
      error: null
    });

    const res = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer suspended-token");

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
  });

  it("rejects conflicting email with a different authUserId without silent relinking (409 DUPLICATE_PROFILE)", async () => {
    const now = new Date();
    state.profiles.set("profile-orig", {
      id: "profile-orig",
      authUserId: "orig-auth-id",
      email: "shared@campufix.edu",
      displayName: "Original User",
      role: UserRole.STAFF,
      accountStatus: AccountStatus.ACTIVE,
      createdAt: now,
      updatedAt: now
    });

    state.adminGetUserMock.mockResolvedValue({
      data: {
        user: makeSupabaseUser({
          id: "different-auth-id",
          email: "shared@campufix.edu"
        })
      },
      error: null
    });

    const res = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer conflicting-token");

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("DUPLICATE_PROFILE");
    expect(state.profiles.get("profile-orig")?.authUserId).toBe("orig-auth-id");
  });

  it("supports hybrid login after Google OAuth user sets a password via Supabase recovery", async () => {
    const googleUser = makeSupabaseUser({
      id: "hybrid-uid-1",
      email: "hybrid@campufix.edu",
      user_metadata: { full_name: "Hybrid User" }
    });

    // 1. User initially signs up with Google OAuth
    state.adminGetUserMock.mockResolvedValue({
      data: { user: googleUser },
      error: null
    });

    const syncRes = await request(app)
      .post("/api/v1/auth/google-sync")
      .set("Authorization", "Bearer google-access-token");
    expect(syncRes.status).toBe(200);
    const createdProfileId = syncRes.body.data.profile.id;

    // 2. User requests password recovery via Supabase Auth
    state.resetPasswordForEmailMock.mockResolvedValue({ data: {}, error: null });
    const forgotRes = await request(app)
      .post("/api/v1/auth/forgot-password")
      .send({ email: "hybrid@campufix.edu" });
    expect(forgotRes.status).toBe(200);
    expect(state.resetPasswordForEmailMock).toHaveBeenCalledWith(
      "hybrid@campufix.edu",
      expect.objectContaining({
        redirectTo: expect.stringMatching(/^https?:\/\/.+\/reset-password$/)
      })
    );

    // 3. User logs in with email + newly set password via POST /api/v1/auth/login
    state.signInWithPasswordMock.mockResolvedValue({
      data: {
        user: googleUser,
        session: {
          access_token: "password-session-token",
          refresh_token: "password-refresh-token",
          expires_in: 3600,
          expires_at: Math.floor(Date.now() / 1000) + 3600
        }
      },
      error: null
    });

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({
        email: "hybrid@campufix.edu",
        password: "NewRecoveredPassword123!"
      });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.profile.id).toBe(createdProfileId);
    expect(loginRes.body.data.session.accessToken).toBe("password-session-token");
    expect(state.profiles.size).toBe(1);

    // 4. User accesses protected endpoint /api/v1/auth/me with session token
    state.clientGetUserMock.mockResolvedValue({
      data: { user: googleUser },
      error: null
    });

    const meRes = await request(app)
      .get("/api/v1/auth/me")
      .set("Authorization", "Bearer password-session-token");
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.id).toBe(createdProfileId);
  });
});
