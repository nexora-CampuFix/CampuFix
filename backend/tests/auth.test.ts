import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { UserRole, AccountStatus } from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { getSupabaseAdminClient } from "../src/config/supabase.js";
import {
  setTokenVerifier,
  resetTokenVerifier
} from "../src/modules/auth/auth.service.js";
import { AppError } from "../src/middleware/errorHandler.js";

const app = createApp();

describe("CampuFix - P03 Authentication Foundation", () => {
  const testRunId = Date.now().toString(36);
  const createdAuthUserIds: string[] = [];
  const createdProfileEmails: string[] = [];

  afterEach(async () => {
    resetTokenVerifier();

    if (createdProfileEmails.length > 0) {
      await prisma.userProfile.deleteMany({
        where: {
          email: { in: [...createdProfileEmails] }
        }
      });
      createdProfileEmails.length = 0;
    }

    if (createdAuthUserIds.length > 0) {
      try {
        const supabaseAdmin = getSupabaseAdminClient();
        for (const uid of createdAuthUserIds) {
          await supabaseAdmin.auth.admin.deleteUser(uid);
        }
      } catch {
        // Ignore cleanup errors if admin client is unavailable
      }
      createdAuthUserIds.length = 0;
    }
  });

  describe("1. Protected Endpoint Token Verification (/api/v1/auth/me & /api/v1/users/me)", () => {
    it("should reject requests without an Authorization header with 401 UNAUTHORIZED", async () => {
      const resAuth = await request(app).get("/api/v1/auth/me");
      expect(resAuth.status).toBe(401);
      expect(resAuth.body).toEqual({
        error: {
          code: "UNAUTHORIZED",
          message: "Missing or malformed Authorization Bearer header"
        }
      });

      const resUsers = await request(app).get("/api/v1/users/me");
      expect(resUsers.status).toBe(401);
      expect(resUsers.body.error.code).toBe("UNAUTHORIZED");
    });

    it("should reject malformed Authorization headers with 401 UNAUTHORIZED", async () => {
      const res = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Token abc123");

      expect(res.status).toBe(401);
      expect(res.body.error.code).toBe("UNAUTHORIZED");
    });

    it("should reject an invalid or forged JWT token via Supabase verification with 401 UNAUTHORIZED", async () => {
      const res = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer invalid.jwt.token.value");

      expect(res.status).toBe(401);
      expect(res.body).toEqual({
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid or expired access token"
        }
      });
    });

    it("should auto-provision a STUDENT_STAFF profile and ignore privileged roles in Supabase user_metadata", async () => {
      const fakeAuthId = `test-auth-${testRunId}-meta`;
      const fakeEmail = `meta.${testRunId}@campufix.test`;
      createdProfileEmails.push(fakeEmail);

      // Simulate a valid token where the user tampered with user_metadata.role = "ADMIN"
      setTokenVerifier({
        async verifyToken(token: string): Promise<User> {
          if (token !== "valid-mock-token-with-admin-metadata") {
            throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
          }
          return {
            id: fakeAuthId,
            email: fakeEmail,
            app_metadata: {},
            user_metadata: {
              display_name: "Tampered Metadata User",
              role: "ADMIN"
            },
            aud: "authenticated",
            created_at: new Date().toISOString()
          } as User;
        }
      });

      const res = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer valid-mock-token-with-admin-metadata");

      expect(res.status).toBe(200);
      expect(res.body.data.user).toMatchObject({
        authUserId: fakeAuthId,
        email: fakeEmail,
        displayName: "Tampered Metadata User",
        role: UserRole.STUDENT_STAFF,
        accountStatus: AccountStatus.ACTIVE
      });
      // Must never trust user_metadata for ADMIN
      expect(res.body.data.user.role).toBe("STUDENT_STAFF");
    });

    it("should reject suspended accounts with 403 ACCOUNT_SUSPENDED", async () => {
      const fakeAuthId = `test-auth-${testRunId}-suspended`;
      const fakeEmail = `suspended.${testRunId}@campufix.test`;
      createdProfileEmails.push(fakeEmail);

      await prisma.userProfile.create({
        data: {
          authUserId: fakeAuthId,
          email: fakeEmail,
          displayName: "Suspended User",
          role: UserRole.STUDENT_STAFF,
          accountStatus: AccountStatus.SUSPENDED
        }
      });

      setTokenVerifier({
        async verifyToken(): Promise<User> {
          return {
            id: fakeAuthId,
            email: fakeEmail,
            app_metadata: {},
            user_metadata: {},
            aud: "authenticated",
            created_at: new Date().toISOString()
          } as User;
        }
      });

      const res = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer suspended-user-token");

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("ACCOUNT_SUSPENDED");
    });
  });

  describe("2. Public Registration Rules & Role Protection (POST /api/v1/auth/register)", () => {
    it("should reject attempts to register with ADMIN role with 403 FORBIDDEN_ROLE_SELECTION", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: `hacker.admin.${testRunId}@campufix.test`,
          password: "Password123!",
          displayName: "Attempted Admin",
          role: "ADMIN"
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_ROLE_SELECTION");
    });

    it("should reject attempts to register with TECHNICIAN role with 403 FORBIDDEN_ROLE_SELECTION", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: `hacker.tech.${testRunId}@campufix.test`,
          password: "Password123!",
          displayName: "Attempted Tech",
          role: "TECHNICIAN"
        });

      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe("FORBIDDEN_ROLE_SELECTION");
    });

    it("should reject invalid registration inputs with 400 VALIDATION_ERROR", async () => {
      const res = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: "not-an-email",
          password: "short"
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("3. Live Supabase Auth Registration, Login & JWT Verification Flow", () => {
    let testEmail = "";
    const testPassword = "CampuFixTestPass!2026";

    beforeEach(() => {
      testEmail = `student.${Date.now()}@example.com`;
      createdProfileEmails.push(testEmail);
    });

    it("should register a STUDENT_STAFF account, log in, and verify the real Supabase JWT on /api/v1/auth/me", async () => {
      // Step 1: Register via public endpoint
      const regRes = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: testEmail,
          password: testPassword,
          displayName: "Integration Student"
        });

      expect(regRes.status).toBe(201);
      const profile = regRes.body.data.profile;
      expect(profile.email).toBe(testEmail);
      expect(profile.displayName).toBe("Integration Student");
      expect(profile.role).toBe(UserRole.STUDENT_STAFF);
      expect(profile.accountStatus).toBe(AccountStatus.ACTIVE);
      createdAuthUserIds.push(profile.authUserId);

      // Step 2: Verify duplicate registration with the same email is rejected with 409 EMAIL_ALREADY_EXISTS
      const dupRes = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: testEmail,
          password: testPassword,
          displayName: "Duplicate Student"
        });
      expect(dupRes.status).toBe(409);
      expect(dupRes.body.error.code).toBe("EMAIL_ALREADY_EXISTS");

      // Step 3: Log in with email & password
      const loginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: testEmail,
          password: testPassword
        });

      expect(loginRes.status).toBe(200);
      expect(loginRes.body.data.profile).toMatchObject({
        email: testEmail,
        role: "STUDENT_STAFF",
        accountStatus: "ACTIVE"
      });
      expect(loginRes.body.data.session).toBeDefined();
      const accessToken = loginRes.body.data.session.accessToken;
      expect(typeof accessToken).toBe("string");
      expect(accessToken.length).toBeGreaterThan(20);

      // Step 4: Call protected endpoint /api/v1/auth/me with real Supabase JWT
      const meRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user).toMatchObject({
        email: testEmail,
        displayName: "Integration Student",
        role: "STUDENT_STAFF",
        accountStatus: "ACTIVE"
      });

      // Step 5: Call /api/v1/users/me with real Supabase JWT
      const usersMeRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${accessToken}`);

      expect(usersMeRes.status).toBe(200);
      expect(usersMeRes.body.data.user.id).toBe(meRes.body.data.user.id);

      // Step 6: Verify wrong password fails login with 401 INVALID_CREDENTIALS
      const badLoginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: testEmail,
          password: "WrongPassword999!"
        });

      expect(badLoginRes.status).toBe(401);
      expect(badLoginRes.body.error.code).toBe("INVALID_CREDENTIALS");
    });
  });
});
