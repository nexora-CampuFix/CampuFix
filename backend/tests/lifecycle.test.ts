import { describe, it, expect, beforeAll, beforeEach, afterAll, afterEach, vi } from "vitest";
import request from "supertest";
import { UserRole, AccountStatus } from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { getSupabaseAdminClient } from "../src/config/supabase.js";
import { setTokenVerifier, resetTokenVerifier } from "../src/modules/auth/auth.service.js";
import { AppError } from "../src/middleware/errorHandler.js";
import { setMailTransport, MailMessage, sendEmail, isSmtpConfigured } from "../src/modules/email/email.service.js";
import { seedInitialAdmin, AdminSeedError } from "../src/modules/admin/admin-seed.service.js";
import { hashToken } from "../src/modules/invitations/invitation.service.js";

// Live Supabase/Postgres round-trips can be slow; allow generous per-test time.
vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const app = createApp();
const runId = Date.now().toString(36);
const SECRET = "test-seed-secret-0123456789";
const STRONG_PW = "Str0ng-Test-Passw0rd!";

const authUserIdsToDelete: string[] = [];
const profileEmailsToDelete: string[] = [];

async function createProfile(label: string, role: UserRole): Promise<{ id: string; email: string; token: string }> {
  const email = `${label}.${runId}@campufix.test`;
  const authUserId = `test-auth-${runId}-${label}`;
  const p = await prisma.userProfile.create({
    data: { authUserId, email, displayName: label, role, accountStatus: AccountStatus.ACTIVE }
  });
  profileEmailsToDelete.push(email);
  return { id: p.id, email, token: `tok-${label}` };
}

function mockVerifier(users: Record<string, { id: string; email: string }>): void {
  setTokenVerifier({
    async verifyToken(token: string): Promise<User> {
      const u = users[token];
      if (!u) throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
      return {
        id: `test-auth-${runId}-${u.email.split(".")[0]}`,
        email: u.email,
        app_metadata: {},
        user_metadata: {},
        aud: "authenticated",
        created_at: new Date().toISOString()
      } as User;
    }
  });
}

async function cleanup(): Promise<void> {
  await prisma.invitation.deleteMany({ where: { email: { contains: `.${runId}@campufix.test` } } });
  await prisma.auditLog.deleteMany({
    where: { OR: [{ actor: { email: { contains: `.${runId}@campufix.test` } } }, { action: "ADMIN_SEEDED", targetType: "UserProfile", metadata: { path: ["email"], string_contains: `.${runId}@campufix.test` } }] }
  });
  await prisma.userProfile.deleteMany({ where: { email: { in: [...profileEmailsToDelete] } } });
  profileEmailsToDelete.length = 0;
  const admin = getSupabaseAdminClient();
  for (const id of authUserIdsToDelete) await admin.auth.admin.deleteUser(id).catch(() => undefined);
  authUserIdsToDelete.length = 0;
}

describe("CampuFix - P04 Email and Account Lifecycle", () => {
  // Never send real mail to fake test addresses: default to a failing stub transport.
  beforeEach(() => {
    setMailTransport({ async send() { throw new Error("stubbed: delivery disabled in tests"); } });
  });

  afterEach(() => {
    resetTokenVerifier();
    setMailTransport(null);
  });

  describe("1. Administrator seed", () => {
    const base = {
      email: `seedadmin.${runId}@campufix.test`,
      password: STRONG_PW,
      configuredSecret: SECRET,
      providedSecret: SECRET
    };

    it("rejects a missing/short configured secret", async () => {
      await expect(seedInitialAdmin({ ...base, configuredSecret: "short", providedSecret: "short" })).rejects.toBeInstanceOf(AdminSeedError);
      await expect(seedInitialAdmin({ ...base, configuredSecret: undefined })).rejects.toBeInstanceOf(AdminSeedError);
    });

    it("rejects a wrong or missing confirmation secret", async () => {
      await expect(seedInitialAdmin({ ...base, providedSecret: "wrong-secret-0123456789" })).rejects.toBeInstanceOf(AdminSeedError);
      await expect(seedInitialAdmin({ ...base, providedSecret: undefined })).rejects.toBeInstanceOf(AdminSeedError);
    });

    it("rejects missing email and weak/missing password (no hardcoded defaults)", async () => {
      await expect(seedInitialAdmin({ ...base, email: undefined })).rejects.toBeInstanceOf(AdminSeedError);
      await expect(seedInitialAdmin({ ...base, password: undefined })).rejects.toBeInstanceOf(AdminSeedError);
      await expect(seedInitialAdmin({ ...base, password: "short" })).rejects.toBeInstanceOf(AdminSeedError);
    });

    it("creates the first admin once and never creates a duplicate admin", async (ctx) => {
      if ((await prisma.userProfile.count({ where: { role: UserRole.ADMIN } })) > 0) {
        ctx.skip();
        return;
      }
      profileEmailsToDelete.push(base.email);
      try {
        expect(await seedInitialAdmin(base)).toBe("CREATED");
        const profile = await prisma.userProfile.findUnique({ where: { email: base.email } });
        expect(profile?.role).toBe(UserRole.ADMIN);
        if (profile) authUserIdsToDelete.push(profile.authUserId);

        // Second run, even with a different email: nothing created.
        expect(await seedInitialAdmin({ ...base, email: `other.${runId}@campufix.test` })).toBe("ALREADY_EXISTS");
        expect(await prisma.userProfile.count({ where: { role: UserRole.ADMIN } })).toBe(1);
      } finally {
        await cleanup();
      }
    });

    it("returns ALREADY_EXISTS without touching Supabase when an admin exists", async () => {
      const admin = await createProfile("existingadmin", UserRole.ADMIN);
      try {
        expect(await seedInitialAdmin({ ...base, email: `new.${runId}@campufix.test` })).toBe("ALREADY_EXISTS");
        expect(await prisma.userProfile.findUnique({ where: { email: `new.${runId}@campufix.test` } })).toBeNull();
        expect(admin.id).toBeTruthy();
      } finally {
        await cleanup();
      }
    });
  });

  describe("1b. Real SMTP delivery", () => {
    it("sends a real email through the configured SMTP provider (skipped if SMTP not configured)", async (ctx) => {
      if (!isSmtpConfigured()) {
        ctx.skip();
        return;
      }
      setMailTransport(null); // use the real SMTP transport for this one test
      const ok = await sendEmail({
        to: process.env.SMTP_USER!,
        subject: `CampuFix SMTP test ${runId}`,
        text: "Automated SMTP delivery test. No action required."
      });
      expect(ok).toBe(true);
    });
  });

  describe("2. Password recovery", () => {
    it("returns the same generic 200 for an unknown email (no account enumeration)", async () => {
      const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: `nobody.${runId}@campufix.test` });
      expect(res.status).toBe(200);
      expect(res.body.data.message).toMatch(/if an account exists/i);
    });

    it("rejects invalid input with 400 VALIDATION_ERROR", async () => {
      const res = await request(app).post("/api/v1/auth/forgot-password").send({ email: "not-an-email" });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("3. Technician invitations", () => {
    let admin: { id: string; email: string; token: string };
    let student: { id: string; email: string; token: string };
    let technician: { id: string; email: string; token: string };

    beforeAll(async () => {
      admin = await createProfile("admin", UserRole.ADMIN);
      student = await createProfile("student", UserRole.STUDENT);
      technician = await createProfile("tech", UserRole.TECHNICIAN);
    });
    afterAll(cleanup);

    function useUsers(): void {
      mockVerifier({
        [admin.token]: admin,
        [student.token]: student,
        [technician.token]: technician
      });
    }

    it("rejects unauthenticated invitation creation (401)", async () => {
      const res = await request(app).post("/api/v1/admin/invitations").send({ email: `x.${runId}@campufix.test` });
      expect(res.status).toBe(401);
    });

    it("rejects STUDENT and TECHNICIAN invitation creation (403)", async () => {
      useUsers();
      for (const u of [student, technician]) {
        const res = await request(app)
          .post("/api/v1/admin/invitations")
          .set("Authorization", `Bearer ${u.token}`)
          .send({ email: `x.${runId}@campufix.test` });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }
      expect(await prisma.invitation.count({ where: { email: `x.${runId}@campufix.test` } })).toBe(0);
    });

    it("validates admin input: bad email and attempts to choose a role (400)", async () => {
      useUsers();
      const bad = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email: "nope" });
      expect(bad.status).toBe(400);
      const role = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ email: `r.${runId}@campufix.test`, role: "STUDENT" });
      expect(role.status).toBe(400);
    });

    it("rejects inviting an email that already has an account (409)", async () => {
      useUsers();
      const res = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${student.token}x`).send({ email: student.email });
      expect(res.status).toBe(401);
      const res2 = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email: student.email });
      expect(res2.status).toBe(409);
    });

    it("admin creates an invitation: email sent, only token hash stored, role forced to TECHNICIAN", async () => {
      useUsers();
      const sent: MailMessage[] = [];
      setMailTransport({ async send(m) { sent.push(m); } });
      const email = `invitee1.${runId}@campufix.test`;

      const res = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email });
      expect(res.status).toBe(201);
      expect(res.body.data.emailDelivery).toBe("SENT");
      expect(res.body.data.inviteUrl).toBeUndefined();
      expect(res.body.data.invitation.role).toBe(UserRole.TECHNICIAN);
      expect(JSON.stringify(res.body)).not.toMatch(/tokenHash|token_hash/);

      expect(sent).toHaveLength(1);
      const token = new URL(sent[0]!.text.match(/https?:\/\/\S+/)![0]).searchParams.get("token")!;
      const row = await prisma.invitation.findFirst({ where: { email } });
      expect(row?.tokenHash).toBe(hashToken(token));
      expect(row?.tokenHash).not.toBe(token);
      expect(row?.invitedById).toBe(admin.id);
    });

    it("rejects invalid invitation tokens (validate + accept)", async () => {
      const v = await request(app).get("/api/v1/auth/invitations/validate").query({ token: "x".repeat(43) });
      expect(v.status).toBe(400);
      expect(v.body.error.code).toBe("INVALID_INVITATION");
      const a = await request(app).post("/api/v1/auth/invitations/accept").send({ token: "y".repeat(43), password: STRONG_PW });
      expect(a.status).toBe(400);
      expect(a.body.error.code).toBe("INVALID_INVITATION");
    });

    it("rejects an expired invitation (410) and creates no account", async () => {
      useUsers();
      const email = `expired.${runId}@campufix.test`;
      const created = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email });
      const token = new URL(created.body.data.inviteUrl).searchParams.get("token")!;
      await prisma.invitation.updateMany({ where: { email }, data: { expiresAt: new Date(Date.now() - 1000) } });

      const v = await request(app).get("/api/v1/auth/invitations/validate").query({ token });
      expect(v.status).toBe(410);
      expect(v.body.error.code).toBe("INVITATION_EXPIRED");
      const a = await request(app).post("/api/v1/auth/invitations/accept").send({ token, password: STRONG_PW });
      expect(a.status).toBe(410);
      expect(await prisma.userProfile.findUnique({ where: { email } })).toBeNull();
    });

    it("full flow: invitee sets own password, becomes TECHNICIAN, can log in; token is single-use; resend revokes old", async () => {
      useUsers();
      const email = `invitee2.${runId}@campufix.test`;
      const first = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email });
      expect(first.body.data.emailDelivery).toBe("FAILED"); // stub transport fails; URL exposed in non-prod
      const oldToken = new URL(first.body.data.inviteUrl).searchParams.get("token")!;

      const second = await request(app).post("/api/v1/admin/invitations").set("Authorization", `Bearer ${admin.token}`).send({ email });
      const token = new URL(second.body.data.inviteUrl).searchParams.get("token")!;
      expect((await request(app).get("/api/v1/auth/invitations/validate").query({ token: oldToken })).status).toBe(400);

      const validate = await request(app).get("/api/v1/auth/invitations/validate").query({ token });
      expect(validate.status).toBe(200);
      expect(validate.body.data).toEqual({ email, role: UserRole.TECHNICIAN });

      const weak = await request(app).post("/api/v1/auth/invitations/accept").send({ token, password: "short" });
      expect(weak.status).toBe(400);
      const injected = await request(app).post("/api/v1/auth/invitations/accept").send({ token, password: STRONG_PW, role: "ADMIN" });
      expect(injected.status).toBe(400);

      const accept = await request(app).post("/api/v1/auth/invitations/accept").send({ token, password: STRONG_PW, displayName: "New Tech" });
      expect(accept.status).toBe(201);
      expect(accept.body.data.user.role).toBe(UserRole.TECHNICIAN);
      expect(accept.body.data.user.email).toBe(email);

      const profile = await prisma.userProfile.findUnique({ where: { email } });
      expect(profile?.role).toBe(UserRole.TECHNICIAN);
      if (profile) authUserIdsToDelete.push(profile.authUserId);
      profileEmailsToDelete.push(email);
      const row = await prisma.invitation.findFirst({ where: { email, status: "ACCEPTED" } });
      expect(row?.acceptedAt).toBeTruthy();

      const reuse = await request(app).post("/api/v1/auth/invitations/accept").send({ token, password: STRONG_PW });
      expect(reuse.status).toBe(400);

      const login = await request(app).post("/api/v1/auth/login").send({ email, password: STRONG_PW });
      expect(login.status).toBe(200);
      expect(login.body.data.profile.role).toBe(UserRole.TECHNICIAN);
    });

    it("public registration still cannot create privileged accounts", async () => {
      for (const role of ["ADMIN", "TECHNICIAN"]) {
        const res = await request(app)
          .post("/api/v1/auth/register")
          .send({ email: `priv.${runId}@campufix.test`, password: STRONG_PW, role });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN_ROLE_SELECTION");
      }
    });

    it("allows an authorized ADMIN to invite another ADMIN while rejecting non-admin callers and non-privileged roles", async () => {
      const admin = await createProfile("inviteradmin2", UserRole.ADMIN);
      const student = await createProfile("nonadminstudent", UserRole.STUDENT);
      mockVerifier({
        [admin.token]: { id: admin.id, email: admin.email },
        [student.token]: { id: student.id, email: student.email }
      });

      const forbidden = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${student.token}`)
        .send({ email: `newadmin.${runId}@campufix.test`, role: "ADMIN" });
      expect(forbidden.status).toBe(403);

      const badRole = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ email: `badrole.${runId}@campufix.test`, role: "STUDENT" });
      expect(badRole.status).toBe(400);

      const newAdminEmail = `invitedadmin.${runId}@campufix.test`;
      const created = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${admin.token}`)
        .send({ email: newAdminEmail, role: "ADMIN" });
      expect(created.status).toBe(201);
      expect(created.body.data.invitation.role).toBe(UserRole.ADMIN);
    });
  });
});
