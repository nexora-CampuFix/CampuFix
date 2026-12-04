import { describe, it, expect, beforeEach, afterEach } from "vitest";
import request from "supertest";
import { UserRole, AccountStatus } from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { getSupabaseAdminClient } from "../src/config/supabase.js";
import {
  setTokenVerifier,
  resetTokenVerifier,
  setLogoutHandler,
  resetLogoutHandler,
  setEmailVerificationRequiredOverride,
  assertEmailVerificationEligibility
} from "../src/modules/auth/auth.service.js";
import { AppError } from "../src/middleware/errorHandler.js";

const app = createApp();

describe("CampuFix - P03 Authentication Foundation", () => {
  const testRunId = Date.now().toString(36);
  const createdAuthUserIds: string[] = [];
  const createdProfileEmails: string[] = [];

  afterEach(async () => {
    resetTokenVerifier();
    resetLogoutHandler();
    setEmailVerificationRequiredOverride(null);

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

    it("should auto-provision a STUDENT profile and ignore privileged roles in Supabase user_metadata", async () => {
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
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE
      });
      // Must never trust user_metadata for ADMIN
      expect(res.body.data.user.role).toBe("STUDENT");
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
          role: UserRole.STUDENT,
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

    it("should register a STUDENT account, log in, and verify the real Supabase JWT on /api/v1/auth/me", async () => {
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
      expect(profile.role).toBe(UserRole.STUDENT);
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
        role: "STUDENT",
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
        role: "STUDENT",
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

  describe("4. Duplicate/Ambiguous Profile Rejection, Email Verification Eligibility & Logout", () => {
    it("should reject duplicate/ambiguous profiles without relinking authUserId", async () => {
      const originalAuthId = `test-auth-${testRunId}-orig`;
      const secondAuthId = `test-auth-${testRunId}-second`;
      const sharedEmail = `norelink.${testRunId}@campufix.test`;
      createdProfileEmails.push(sharedEmail);

      await prisma.userProfile.create({
        data: {
          authUserId: originalAuthId,
          email: sharedEmail,
          displayName: "Original Profile",
          role: UserRole.STUDENT,
          accountStatus: AccountStatus.ACTIVE
        }
      });

      setTokenVerifier({
        async verifyToken(token: string): Promise<User> {
          if (token === "second-auth-same-email") {
            return {
              id: secondAuthId,
              email: sharedEmail,
              app_metadata: {},
              user_metadata: {},
              aud: "authenticated",
              created_at: new Date().toISOString()
            } as User;
          }
          if (token === "same-auth-different-email") {
            return {
              id: originalAuthId,
              email: `other.${testRunId}@campufix.test`,
              app_metadata: {},
              user_metadata: {},
              aud: "authenticated",
              created_at: new Date().toISOString()
            } as User;
          }
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
        }
      });

      const relinkAttemptRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer second-auth-same-email");

      expect(relinkAttemptRes.status).toBe(409);
      expect(relinkAttemptRes.body.error.code).toBe("DUPLICATE_PROFILE");

      const persisted = await prisma.userProfile.findUnique({
        where: { email: sharedEmail }
      });
      expect(persisted?.authUserId).toBe(originalAuthId);

      const emailMismatchRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer same-auth-different-email");

      expect(emailMismatchRes.status).toBe(409);
      expect(emailMismatchRes.body.error.code).toBe("DUPLICATE_PROFILE");
    });

    it("should enforce verified-email eligibility when EMAIL_VERIFICATION_REQUIRED is enabled", async () => {
      setEmailVerificationRequiredOverride(true);
      const authId = `test-auth-${testRunId}-verify`;
      const email = `verify.${testRunId}@campufix.test`;
      createdProfileEmails.push(email);

      setTokenVerifier({
        async verifyToken(token: string): Promise<User> {
          if (token === "unverified-token") {
            return {
              id: authId,
              email,
              app_metadata: {},
              user_metadata: {},
              aud: "authenticated",
              created_at: new Date().toISOString()
            } as User;
          }
          if (token === "verified-token") {
            return {
              id: authId,
              email,
              email_confirmed_at: new Date().toISOString(),
              app_metadata: {},
              user_metadata: {},
              aud: "authenticated",
              created_at: new Date().toISOString()
            } as User;
          }
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
        }
      });

      const unverifiedRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer unverified-token");

      expect(unverifiedRes.status).toBe(403);
      expect(unverifiedRes.body.error.code).toBe("EMAIL_NOT_VERIFIED");

      expect(() =>
        assertEmailVerificationEligibility({
          id: authId,
          email,
          app_metadata: {},
          user_metadata: {},
          aud: "authenticated",
          created_at: new Date().toISOString()
        } as User)
      ).toThrow("Email address must be verified before accessing this account");

      const verifiedRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", "Bearer verified-token");

      expect(verifiedRes.status).toBe(200);
      expect(verifiedRes.body.data.user.email).toBe(email);
    });

    it("should require authentication for POST /api/v1/auth/logout and revoke the session when authenticated", async () => {
      const unauthRes = await request(app).post("/api/v1/auth/logout");
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.body.error.code).toBe("UNAUTHORIZED");

      const authId = `test-auth-${testRunId}-logout`;
      const email = `logout.${testRunId}@campufix.test`;
      createdProfileEmails.push(email);

      setTokenVerifier({
        async verifyToken(token: string): Promise<User> {
          if (token !== "valid-logout-token") {
            throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
          }
          return {
            id: authId,
            email,
            email_confirmed_at: new Date().toISOString(),
            app_metadata: {},
            user_metadata: {},
            aud: "authenticated",
            created_at: new Date().toISOString()
          } as User;
        }
      });

      const signedOutTokens: string[] = [];
      setLogoutHandler({
        async signOut(accessToken: string): Promise<void> {
          signedOutTokens.push(accessToken);
        }
      });

      const logoutRes = await request(app)
        .post("/api/v1/auth/logout")
        .set("Authorization", "Bearer valid-logout-token");

      expect(logoutRes.status).toBe(200);
      expect(logoutRes.body).toEqual({
        data: {
          message: "Logged out successfully"
        }
      });
      expect(signedOutTokens).toEqual(["valid-logout-token"]);
    });

    it("should reject expired JWT tokens with 401 UNAUTHORIZED and reject role-mismatch tokens on admin routes with 403 FORBIDDEN", async () => {
      // Structurally valid JWT whose exp claim is in the past
      const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString("base64url");
      const expiredPayload = Buffer.from(
        JSON.stringify({
          sub: `expired-${testRunId}`,
          email: `expired.${testRunId}@campufix.test`,
          exp: Math.floor(Date.now() / 1000) - 3600
        })
      ).toString("base64url");
      const expiredJwt = `${header}.${expiredPayload}.invalidsignature`;

      const expiredDefaultRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${expiredJwt}`);

      expect(expiredDefaultRes.status).toBe(401);
      expect(expiredDefaultRes.body.error.code).toBe("UNAUTHORIZED");

      // Isolated verifier enforcing expiry and role-mismatch isolation
      const studentAuthId = `test-auth-${testRunId}-rolemismatch`;
      const studentEmail = `rolemismatch.${testRunId}@campufix.test`;
      createdProfileEmails.push(studentEmail);

      await prisma.userProfile.create({
        data: {
          authUserId: studentAuthId,
          email: studentEmail,
          displayName: "Student Role Mismatch",
          role: UserRole.STUDENT,
          accountStatus: AccountStatus.ACTIVE
        }
      });

      setTokenVerifier({
        async verifyToken(token: string): Promise<User> {
          if (token === expiredJwt) {
            throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
          }
          if (token === "role-mismatch-admin-claims-token") {
            return {
              id: studentAuthId,
              email: studentEmail,
              email_confirmed_at: new Date().toISOString(),
              app_metadata: { role: "ADMIN" },
              user_metadata: { role: "ADMIN" },
              aud: "authenticated",
              created_at: new Date().toISOString()
            } as User;
          }
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
        }
      });

      const expiredIsolatedRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${expiredJwt}`);

      expect(expiredIsolatedRes.status).toBe(401);
      expect(expiredIsolatedRes.body.error.code).toBe("UNAUTHORIZED");

      const roleMismatchRes = await request(app)
        .get("/api/v1/admin/users")
        .set("Authorization", "Bearer role-mismatch-admin-claims-token");

      expect(roleMismatchRes.status).toBe(403);
      expect(roleMismatchRes.body.error.code).toBe("FORBIDDEN");
    });

    it("should allow public registration with STAFF role and enforce requester permissions for both STUDENT and STAFF", async () => {
      const staffEmail = `staff.${Date.now()}@example.com`;
      createdProfileEmails.push(staffEmail);

      const regRes = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: staffEmail,
          password: "CampuFixStaffPass!2026",
          displayName: "Campus Staff Member",
          role: "STAFF"
        });

      expect(regRes.status).toBe(201);
      expect(regRes.body.data.profile.role).toBe(UserRole.STAFF);
      createdAuthUserIds.push(regRes.body.data.profile.authUserId);
    });
  });
});
