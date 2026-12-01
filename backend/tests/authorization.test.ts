import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import request from "supertest";
import {
  AccountStatus,
  RequestPriority,
  RequestStatus,
  UserRole
} from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  setTokenVerifier,
  resetTokenVerifier
} from "../src/modules/auth/auth.service.js";
import {
  resetAllRateLimiters,
  setRateLimitMaxOverride
} from "../src/middleware/rateLimiter.js";
import { AppError } from "../src/middleware/errorHandler.js";
import {
  recordAuditLog,
  sanitizeAuditMetadata
} from "../src/modules/audit/audit.service.js";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const app = createApp();
const runId = Date.now().toString(36);

interface TestActor {
  id: string;
  authUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  token: string;
}

describe("CampuFix - P05 Authorization and Security", () => {
  let adminActor: TestActor;
  let studentA: TestActor;
  let studentB: TestActor;
  let tech1: TestActor;
  let tech2: TestActor;

  let campusId: string;
  let blockId: string;
  let floorId: string;
  let roomId: string;
  let categoryId: string;

  let reqAssignedToTech1Id: string;
  let reqUnassignedByStudentBId: string;
  let reqAssignedToTech2Id: string;

  const createdEmails: string[] = [];

  async function createActor(
    label: string,
    role: UserRole,
    displayName: string
  ): Promise<TestActor> {
    const email = `${label}.${runId}@campufix.test`;
    const authUserId = `auth-${runId}-${label}`;
    const profile = await prisma.userProfile.create({
      data: {
        authUserId,
        email,
        displayName,
        role,
        accountStatus: AccountStatus.ACTIVE
      }
    });
    createdEmails.push(email);
    return {
      id: profile.id,
      authUserId,
      email,
      displayName,
      role,
      token: `token-${label}-${runId}`
    };
  }

  function installMockTokenVerifier(
    customMetadataByToken: Record<string, Record<string, unknown>> = {}
  ): void {
    const actors = [adminActor, studentA, studentB, tech1, tech2].filter(Boolean);
    const byToken = new Map<string, TestActor>(actors.map((a) => [a.token, a]));

    setTokenVerifier({
      async verifyToken(token: string): Promise<User> {
        const actor = byToken.get(token);
        if (!actor) {
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
        }
        return {
          id: actor.authUserId,
          email: actor.email,
          app_metadata: customMetadataByToken[token] ?? {},
          user_metadata: customMetadataByToken[token] ?? {},
          aud: "authenticated",
          created_at: new Date().toISOString()
        } as User;
      }
    });
  }

  beforeAll(async () => {
    adminActor = await createActor("p05admin", UserRole.ADMIN, "Chief Admin");
    studentA = await createActor(
      "p05studenta",
      UserRole.STUDENT,
      "SecretReporterAliceUniqueName"
    );
    studentB = await createActor(
      "p05studentb",
      UserRole.STUDENT,
      "SecretReporterBobUniqueName"
    );
    tech1 = await createActor("p05tech1", UserRole.TECHNICIAN, "Tech One");
    tech2 = await createActor("p05tech2", UserRole.TECHNICIAN, "Tech Two");

    const campus = await prisma.campus.create({
      data: {
        name: `P05 Engineering Campus ${runId}`,
        code: `P05-ENG-${runId}`
      }
    });
    campusId = campus.id;

    const block = await prisma.block.create({
      data: {
        campusId,
        name: `Block A ${runId}`
      }
    });
    blockId = block.id;

    const floor = await prisma.floor.create({
      data: {
        blockId,
        name: "Floor 1"
      }
    });
    floorId = floor.id;

    const room = await prisma.room.create({
      data: {
        floorId,
        name: "Room 101"
      }
    });
    roomId = room.id;

    const category = await prisma.maintenanceCategory.create({
      data: {
        name: `P05 Electrical ${runId}`,
        description: "Electrical fixtures and wiring"
      }
    });
    categoryId = category.id;

    // Request 1: Submitted by Student A, assigned to Tech 1
    const req1 = await prisma.maintenanceRequest.create({
      data: {
        requestNumber: `CF-TEST-${runId}-1`,
        title: `Flickering projector in Room 101 (${runId})`,
        description: "The ceiling projector flickers intermittently during lectures.",
        categoryId,
        campusId,
        blockId,
        floorId,
        roomId,
        additionalLocationDetails: "Front podium area",
        requesterId: studentA.id,
        assignedTechnicianId: tech1.id,
        status: RequestStatus.ASSIGNED,
        priority: RequestPriority.HIGH
      }
    });
    reqAssignedToTech1Id = req1.id;

    // Status history for Request 1: initial SUBMITTED by Student A (actor = studentA!) + ASSIGNED by Admin
    await prisma.requestStatusHistory.createMany({
      data: [
        {
          requestId: req1.id,
          actorUserId: studentA.id,
          previousStatus: null,
          newStatus: RequestStatus.SUBMITTED,
          note: "Initial submission"
        },
        {
          requestId: req1.id,
          actorUserId: adminActor.id,
          previousStatus: RequestStatus.SUBMITTED,
          newStatus: RequestStatus.ASSIGNED,
          note: "Assigned to technician"
        }
      ]
    });

    await prisma.assignmentHistory.create({
      data: {
        requestId: req1.id,
        actorUserId: adminActor.id,
        previousTechnicianId: null,
        newTechnicianId: tech1.id
      }
    });

    // Request 2: Submitted by Student B, unassigned
    const req2 = await prisma.maintenanceRequest.create({
      data: {
        requestNumber: `CF-TEST-${runId}-2`,
        title: `Leaking corridor tap (${runId})`,
        description: "Water dripping continuously in the corridor sink.",
        categoryId,
        campusId,
        requesterId: studentB.id,
        assignedTechnicianId: null,
        status: RequestStatus.SUBMITTED
      }
    });
    reqUnassignedByStudentBId = req2.id;

    await prisma.requestStatusHistory.create({
      data: {
        requestId: req2.id,
        actorUserId: studentB.id,
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED,
        note: "Submitted by student B"
      }
    });

    // Request 3: Submitted by Student B, assigned to Tech 2
    const req3 = await prisma.maintenanceRequest.create({
      data: {
        requestNumber: `CF-TEST-${runId}-3`,
        title: `Broken window latch (${runId})`,
        description: "Window latch does not lock.",
        categoryId,
        campusId,
        requesterId: studentB.id,
        assignedTechnicianId: tech2.id,
        status: RequestStatus.ASSIGNED,
        priority: RequestPriority.MEDIUM
      }
    });
    reqAssignedToTech2Id = req3.id;
  });

  afterEach(() => {
    resetTokenVerifier();
    setRateLimitMaxOverride(null);
    resetAllRateLimiters();
  });

  afterAll(async () => {
    resetTokenVerifier();
    setRateLimitMaxOverride(null);
    resetAllRateLimiters();

    await prisma.assignmentHistory.deleteMany({
      where: {
        requestId: {
          in: [
            reqAssignedToTech1Id,
            reqUnassignedByStudentBId,
            reqAssignedToTech2Id
          ].filter(Boolean)
        }
      }
    });
    await prisma.requestStatusHistory.deleteMany({
      where: {
        requestId: {
          in: [
            reqAssignedToTech1Id,
            reqUnassignedByStudentBId,
            reqAssignedToTech2Id
          ].filter(Boolean)
        }
      }
    });
    await prisma.maintenanceRequest.deleteMany({
      where: {
        id: {
          in: [
            reqAssignedToTech1Id,
            reqUnassignedByStudentBId,
            reqAssignedToTech2Id
          ].filter(Boolean)
        }
      }
    });

    if (categoryId) {
      await prisma.maintenanceCategory.deleteMany({ where: { id: categoryId } });
    }
    if (campusId) {
      await prisma.campus.deleteMany({ where: { id: campusId } });
    }

    await prisma.auditLog.deleteMany({
      where: {
        OR: [
          { actor: { email: { in: createdEmails } } },
          { targetId: { in: [adminActor?.id, studentA?.id, studentB?.id, tech1?.id, tech2?.id].filter(Boolean) as string[] } }
        ]
      }
    });

    if (createdEmails.length > 0) {
      await prisma.userProfile.deleteMany({
        where: { email: { in: createdEmails } }
      });
    }
  });

  describe("1. Role-Based Authorization Across Protected Routes", () => {
    it("rejects unauthenticated requests across all protected routes with 401 UNAUTHORIZED", async () => {
      const endpoints = [
        { method: "get" as const, path: "/api/v1/users" },
        { method: "get" as const, path: `/api/v1/users/${studentA.id}` },
        { method: "patch" as const, path: "/api/v1/users/me" },
        { method: "patch" as const, path: `/api/v1/users/${studentA.id}/status` },
        { method: "get" as const, path: "/api/v1/admin/audit-logs" },
        { method: "get" as const, path: "/api/v1/requests" },
        { method: "get" as const, path: `/api/v1/requests/${reqAssignedToTech1Id}` },
        {
          method: "get" as const,
          path: `/api/v1/requests/${reqAssignedToTech1Id}/status-history`
        },
        {
          method: "get" as const,
          path: `/api/v1/requests/${reqAssignedToTech1Id}/assignment-history`
        }
      ];

      for (const ep of endpoints) {
        const res = await request(app)[ep.method](ep.path);
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("UNAUTHORIZED");
      }
    });

    it("rejects STUDENT and TECHNICIAN from admin-only user management and audit routes with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      for (const nonAdmin of [studentA, tech1]) {
        const listUsersRes = await request(app)
          .get("/api/v1/users")
          .set("Authorization", `Bearer ${nonAdmin.token}`);
        expect(listUsersRes.status).toBe(403);
        expect(listUsersRes.body.error.code).toBe("FORBIDDEN");

        const suspendRes = await request(app)
          .patch(`/api/v1/users/${studentB.id}/status`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ accountStatus: "SUSPENDED" });
        expect(suspendRes.status).toBe(403);
        expect(suspendRes.body.error.code).toBe("FORBIDDEN");

        const auditRes = await request(app)
          .get("/api/v1/admin/audit-logs")
          .set("Authorization", `Bearer ${nonAdmin.token}`);
        expect(auditRes.status).toBe(403);
        expect(auditRes.body.error.code).toBe("FORBIDDEN");
      }
    });

    it("allows ADMIN to list users, filter by role, and view audit logs", async () => {
      installMockTokenVerifier();

      const listRes = await request(app)
        .get("/api/v1/users")
        .query({ role: "TECHNICIAN", search: runId })
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(listRes.status).toBe(200);
      expect(Array.isArray(listRes.body.data.users)).toBe(true);
      expect(listRes.body.data.users.length).toBeGreaterThanOrEqual(2);
      for (const u of listRes.body.data.users) {
        expect(u.role).toBe(UserRole.TECHNICIAN);
      }
      expect(listRes.body.meta).toMatchObject({
        page: 1,
        limit: 25
      });

      const auditRes = await request(app)
        .get("/api/v1/admin/audit-logs")
        .set("Authorization", `Bearer ${adminActor.token}`);
      expect(auditRes.status).toBe(200);
      expect(Array.isArray(auditRes.body.data.auditLogs)).toBe(true);
    });

    it("enforces own-account access on GET /api/v1/users/:userId and blocks self-privilege escalation on PATCH /api/v1/users/me", async () => {
      installMockTokenVerifier({
        // Even if JWT metadata claims ADMIN, database role STUDENT must prevail
        [studentA.token]: { role: "ADMIN", is_super_admin: true }
      });

      // Student A can read own user record
      const ownRes = await request(app)
        .get(`/api/v1/users/${studentA.id}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(ownRes.status).toBe(200);
      expect(ownRes.body.data.user.id).toBe(studentA.id);
      expect(ownRes.body.data.user.role).toBe(UserRole.STUDENT);

      // Student A cannot read Student B's user record
      const otherRes = await request(app)
        .get(`/api/v1/users/${studentB.id}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(otherRes.status).toBe(403);
      expect(otherRes.body.error.code).toBe("FORBIDDEN");

      // Technician 1 cannot read Student A's user record
      const techOtherRes = await request(app)
        .get(`/api/v1/users/${studentA.id}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(techOtherRes.status).toBe(403);
      expect(techOtherRes.body.error.code).toBe("FORBIDDEN");

      // Admin can read any user record
      const adminReadRes = await request(app)
        .get(`/api/v1/users/${studentA.id}`)
        .set("Authorization", `Bearer ${adminActor.token}`);
      expect(adminReadRes.status).toBe(200);
      expect(adminReadRes.body.data.user.id).toBe(studentA.id);

      // Student A cannot escalate role via PATCH /api/v1/users/me
      const escalateRes = await request(app)
        .patch("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({ displayName: "Tried Admin", role: "ADMIN" });
      expect(escalateRes.status).toBe(403);
      expect(escalateRes.body.error.code).toBe("FORBIDDEN");

      // Student A can update own displayName safely
      const updateNameRes = await request(app)
        .patch("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({ displayName: studentA.displayName });
      expect(updateNameRes.status).toBe(200);
      expect(updateNameRes.body.data.user.role).toBe(UserRole.STUDENT);
    });
  });

  describe("2. Account Suspension Checks, Restrictions & Historical Preservation", () => {
    it("prevents an admin from suspending their own account", async () => {
      installMockTokenVerifier();

      const res = await request(app)
        .patch(`/api/v1/users/${adminActor.id}/status`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ accountStatus: "SUSPENDED" });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("CANNOT_SUSPEND_SELF");
    });

    it("suspends an account, blocks all protected access with 403 ACCOUNT_SUSPENDED, preserves historical records, Logs audit, and allows reactivation", async () => {
      installMockTokenVerifier();

      // 1. Admin suspends Student B
      const suspendRes = await request(app)
        .patch(`/api/v1/users/${studentB.id}/status`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ accountStatus: "SUSPENDED" });

      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.user.accountStatus).toBe(AccountStatus.SUSPENDED);

      // 2. Suspended user is blocked on all protected routes
      for (const path of [
        "/api/v1/auth/me",
        "/api/v1/users/me",
        "/api/v1/requests",
        `/api/v1/requests/${reqUnassignedByStudentBId}`
      ]) {
        const blockedRes = await request(app)
          .get(path)
          .set("Authorization", `Bearer ${studentB.token}`);
        expect(blockedRes.status).toBe(403);
        expect(blockedRes.body.error.code).toBe("ACCOUNT_SUSPENDED");
      }

      // 3. Historical records (requests & status histories) of Student B are preserved
      const preservedReq = await prisma.maintenanceRequest.findUnique({
        where: { id: reqUnassignedByStudentBId }
      });
      expect(preservedReq).not.toBeNull();
      expect(preservedReq?.requesterId).toBe(studentB.id);

      const preservedHistoryCount = await prisma.requestStatusHistory.count({
        where: { requestId: reqUnassignedByStudentBId }
      });
      expect(preservedHistoryCount).toBeGreaterThanOrEqual(1);

      // 4. Audit record was created for USER_SUSPENDED
      const auditSuspension = await prisma.auditLog.findFirst({
        where: {
          actorUserId: adminActor.id,
          action: "USER_SUSPENDED",
          targetId: studentB.id
        }
      });
      expect(auditSuspension).not.toBeNull();

      // 5. Admin reactivates Student B
      const activateRes = await request(app)
        .patch(`/api/v1/users/${studentB.id}/status`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ accountStatus: "ACTIVE" });

      expect(activateRes.status).toBe(200);
      expect(activateRes.body.data.user.accountStatus).toBe(AccountStatus.ACTIVE);

      // 6. Student B can access protected routes again
      const restoredRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentB.token}`);
      expect(restoredRes.status).toBe(200);
    });
  });

  describe("3. Request Ownership & Cross-User Request Access Restrictions", () => {
    it("restricts STUDENT list to own requests only and rejects cross-user detail/history access with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      // Student A lists requests -> sees only reqAssignedToTech1Id, never Student B's requests
      const listARes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`);

      expect(listARes.status).toBe(200);
      const idsForA = listARes.body.data.requests.map((r: { id: string }) => r.id);
      expect(idsForA).toContain(reqAssignedToTech1Id);
      expect(idsForA).not.toContain(reqUnassignedByStudentBId);
      expect(idsForA).not.toContain(reqAssignedToTech2Id);

      // Student A can fetch own request detail
      const ownDetailRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech1Id}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(ownDetailRes.status).toBe(200);
      expect(ownDetailRes.body.data.request.id).toBe(reqAssignedToTech1Id);
      expect(ownDetailRes.body.data.request.requesterId).toBe(studentA.id);

      // Student A cannot fetch Student B's request detail -> 403 FORBIDDEN
      const crossDetailRes = await request(app)
        .get(`/api/v1/requests/${reqUnassignedByStudentBId}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(crossDetailRes.status).toBe(403);
      expect(crossDetailRes.body.error.code).toBe("FORBIDDEN");
      // Error response must not leak Student B's identity
      const crossErrJson = JSON.stringify(crossDetailRes.body);
      expect(crossErrJson).not.toContain(studentB.email);
      expect(crossErrJson).not.toContain(studentB.displayName);
      expect(crossErrJson).not.toContain(studentB.id);

      // Student A cannot fetch Student B's request status history or assignment history
      const crossStatusHistRes = await request(app)
        .get(`/api/v1/requests/${reqUnassignedByStudentBId}/status-history`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(crossStatusHistRes.status).toBe(403);

      const crossAssignHistRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech2Id}/assignment-history`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(crossAssignHistRes.status).toBe(403);
    });
  });

  describe("4. Technician Assignment Restrictions & Reporter Privacy Verification", () => {
    it("restricts TECHNICIAN to assigned requests only and rejects unassigned or other-technician requests with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      // Tech 1 lists requests -> only receives reqAssignedToTech1Id
      const listRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${tech1.token}`);

      expect(listRes.status).toBe(200);
      const returnedIds = listRes.body.data.requests.map((r: { id: string }) => r.id);
      expect(returnedIds).toEqual([reqAssignedToTech1Id]);

      // Tech 1 cannot view unassigned request (reqUnassignedByStudentBId)
      const unassignedRes = await request(app)
        .get(`/api/v1/requests/${reqUnassignedByStudentBId}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(unassignedRes.status).toBe(403);
      expect(unassignedRes.body.error.code).toBe("FORBIDDEN");

      // Tech 1 cannot view request assigned to Tech 2 (reqAssignedToTech2Id)
      const otherTechRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech2Id}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(otherTechRes.status).toBe(403);
      expect(otherTechRes.body.error.code).toBe("FORBIDDEN");

      // Tech 1 cannot view status-history or assignment-history of unassigned/other-tech requests
      const unassignedStatusRes = await request(app)
        .get(`/api/v1/requests/${reqUnassignedByStudentBId}/status-history`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(unassignedStatusRes.status).toBe(403);

      const otherTechAssignRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech2Id}/assignment-history`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(otherTechAssignRes.status).toBe(403);
    });

    it("excludes all reporter identity fields and values from technician list, detail, nested relations, search, and error responses", async () => {
      installMockTokenVerifier();

      const forbiddenKeys = [
        "requesterId",
        "requester_id",
        "requester",
        "reporter",
        "reporterId",
        "reporter_id",
        "reporterName",
        "reporterEmail",
        "actorUserId",
        "actor_user_id",
        "actor",
        "authUserId",
        "auth_user_id"
      ];

      const forbiddenValues = [
        studentA.id,
        studentA.authUserId,
        studentA.email,
        studentA.displayName,
        studentB.id,
        studentB.authUserId,
        studentB.email,
        studentB.displayName
      ];

      function assertZeroReporterLeakage(payload: unknown): void {
        const serialized = JSON.stringify(payload);
        for (const key of forbiddenKeys) {
          expect(serialized).not.toContain(`"${key}":`);
        }
        for (const val of forbiddenValues) {
          expect(serialized).not.toContain(val);
        }
      }

      // 1. Check technician LIST response
      const listRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(listRes.status).toBe(200);
      expect(listRes.body.data.requests).toHaveLength(1);
      assertZeroReporterLeakage(listRes.body);

      // 2. Check technician DETAIL response (including nested category, campus, block, floor, room, statusHistories, assignmentHistories)
      const detailRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech1Id}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(detailRes.status).toBe(200);
      const dto = detailRes.body.data.request;
      expect(dto.id).toBe(reqAssignedToTech1Id);
      expect(dto.campus.id).toBe(campusId);
      expect(dto.block.id).toBe(blockId);
      expect(dto.floor.id).toBe(floorId);
      expect(dto.room.id).toBe(roomId);
      expect(dto.category.id).toBe(categoryId);
      expect(dto.assignedTechnician).toEqual({
        id: tech1.id,
        displayName: tech1.displayName
      });
      expect(dto.statusHistories.length).toBeGreaterThanOrEqual(2);
      expect(dto.assignmentHistories.length).toBeGreaterThanOrEqual(1);
      assertZeroReporterLeakage(detailRes.body);

      // 3. Check technician STATUS HISTORY endpoint
      const statusHistRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech1Id}/status-history`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(statusHistRes.status).toBe(200);
      expect(statusHistRes.body.data.statusHistory.length).toBeGreaterThanOrEqual(2);
      assertZeroReporterLeakage(statusHistRes.body);

      // 4. Check technician ASSIGNMENT HISTORY endpoint
      const assignHistRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech1Id}/assignment-history`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(assignHistRes.status).toBe(200);
      expect(assignHistRes.body.data.assignmentHistory.length).toBeGreaterThanOrEqual(1);
      assertZeroReporterLeakage(assignHistRes.body);

      // 5. Check technician SEARCH endpoint: searching by reporter name or email must return 0 matches
      const searchByReporterName = await request(app)
        .get("/api/v1/requests")
        .query({ search: studentA.displayName })
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(searchByReporterName.status).toBe(200);
      expect(searchByReporterName.body.data.requests).toHaveLength(0);
      assertZeroReporterLeakage(searchByReporterName.body);

      const searchByReporterEmail = await request(app)
        .get("/api/v1/requests")
        .query({ search: studentA.email })
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(searchByReporterEmail.status).toBe(200);
      expect(searchByReporterEmail.body.data.requests).toHaveLength(0);
      assertZeroReporterLeakage(searchByReporterEmail.body);

      // Searching by legitimate title keyword returns the assigned request without identity leakage
      const searchByTitle = await request(app)
        .get("/api/v1/requests")
        .query({ search: "projector" })
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(searchByTitle.status).toBe(200);
      expect(searchByTitle.body.data.requests).toHaveLength(1);
      assertZeroReporterLeakage(searchByTitle.body);

      // 6. Check technician ERROR responses (403, 404, 400)
      const forbiddenRes = await request(app)
        .get(`/api/v1/requests/${reqUnassignedByStudentBId}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(forbiddenRes.status).toBe(403);
      assertZeroReporterLeakage(forbiddenRes.body);

      const notFoundRes = await request(app)
        .get("/api/v1/requests/00000000-0000-4000-8000-000000000000")
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(notFoundRes.status).toBe(404);
      assertZeroReporterLeakage(notFoundRes.body);

      const badIdRes = await request(app)
        .get("/api/v1/requests/not-a-valid-uuid")
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(badIdRes.status).toBe(400);
      assertZeroReporterLeakage(badIdRes.body);
    });

    it("includes reporter identity in ADMIN responses", async () => {
      installMockTokenVerifier();

      const adminDetailRes = await request(app)
        .get(`/api/v1/requests/${reqAssignedToTech1Id}`)
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(adminDetailRes.status).toBe(200);
      expect(adminDetailRes.body.data.request.requesterId).toBe(studentA.id);
      expect(adminDetailRes.body.data.request.requester).toEqual({
        id: studentA.id,
        email: studentA.email,
        displayName: studentA.displayName,
        role: UserRole.STUDENT
      });
    });
  });

  describe("5. Audit Logging & Secret Scrubbing", () => {
    it("strips passwords, tokens, and secrets from audit log metadata", async () => {
      const sanitized = sanitizeAuditMetadata({
        email: "user@campufix.test",
        role: "TECHNICIAN",
        password: "SuperSecretPassword123!",
        accessToken: "jwt-access-token",
        refreshToken: "jwt-refresh-token",
        tokenHash: "sha256-hash",
        secret: "admin-seed-secret",
        inviteUrl: "http://localhost:5173/accept-invitation?token=abc",
        nested: {
          safeField: "kept",
          smtpPassword: "hidden"
        }
      });

      expect(sanitized).toEqual({
        email: "user@campufix.test",
        role: "TECHNICIAN",
        nested: {
          safeField: "kept"
        }
      });

      const entry = await recordAuditLog({
        actorUserId: adminActor.id,
        action: "SECURITY_TEST_AUDIT",
        targetType: "UserProfile",
        targetId: studentA.id,
        metadata: {
          note: "Audit test",
          password: "MustNeverBeSaved",
          accessToken: "BearerSecretToken"
        }
      });

      const serialized = JSON.stringify(entry);
      expect(serialized).toContain("Audit test");
      expect(serialized).not.toContain("MustNeverBeSaved");
      expect(serialized).not.toContain("BearerSecretToken");
    });
  });

  describe("6. Rate Limiting", () => {
    it("sets RateLimit headers and returns 429 RATE_LIMIT_EXCEEDED when limit is exceeded", async () => {
      installMockTokenVerifier();
      resetAllRateLimiters();
      setRateLimitMaxOverride(3);

      for (let i = 1; i <= 3; i++) {
        const okRes = await request(app)
          .get("/api/v1/users/me")
          .set("Authorization", `Bearer ${studentA.token}`);
        expect(okRes.status).toBe(200);
        expect(okRes.headers["ratelimit-limit"]).toBe("3");
      }

      const limitedRes = await request(app)
        .get("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentA.token}`);

      expect(limitedRes.status).toBe(429);
      expect(limitedRes.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
      expect(limitedRes.headers["retry-after"]).toBeDefined();
    });

    it("prevents X-Forwarded-For spoofing bypass on auth endpoints when trust proxy is disabled", async () => {
      resetAllRateLimiters();
      setRateLimitMaxOverride(2);

      for (let i = 1; i <= 2; i++) {
        const res = await request(app)
          .post("/api/v1/auth/forgot-password")
          .set("X-Forwarded-For", `203.0.113.${i}`)
          .send({ email: `ratelimit.${runId}@campufix.test` });
        expect(res.status).toBe(200);
      }

      const spoofedRes = await request(app)
        .post("/api/v1/auth/forgot-password")
        .set("X-Forwarded-For", "198.51.100.99")
        .send({ email: `ratelimit.${runId}@campufix.test` });

      expect(spoofedRes.status).toBe(429);
      expect(spoofedRes.body.error.code).toBe("RATE_LIMIT_EXCEEDED");
    });

    it("enforces per-identity rate limits on /api/v1/requests without blocking other users", async () => {
      installMockTokenVerifier();
      resetAllRateLimiters();
      setRateLimitMaxOverride(null);
      setRateLimitMaxOverride(2, "requests");

      for (let i = 1; i <= 2; i++) {
        const okRes = await request(app)
          .get("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`);
        expect(okRes.status).toBe(200);
      }

      const limitedA = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(limitedA.status).toBe(429);
      expect(limitedA.body.error.code).toBe("RATE_LIMIT_EXCEEDED");

      // A different authenticated user from the same IP should still pass
      const okB = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${studentB.token}`);
      expect(okB.status).toBe(200);
    });
  });
});

