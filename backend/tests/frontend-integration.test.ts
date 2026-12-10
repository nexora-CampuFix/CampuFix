import {
  describe,
  it,
  expect,
  beforeAll,
  afterAll,
  afterEach,
  vi
} from "vitest";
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
import { resetAllRateLimiters } from "../src/middleware/rateLimiter.js";
import { AppError } from "../src/middleware/errorHandler.js";

vi.setConfig({ testTimeout: 90000, hookTimeout: 60000 });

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

describe("CampuFix - P09 Frontend API Integration (Role-Based Screens, Forms, Workflow Actions & Privacy Enforcement)", () => {
  let adminActor: TestActor;
  let studentActor: TestActor;
  let otherStudentActor: TestActor;
  let tech1Actor: TestActor;
  let tech2Actor: TestActor;

  let campusId: string;
  let blockId: string;
  let floorId: string;
  let roomId: string;
  let categoryId: string;

  const createdEmails: string[] = [];
  const createdRequestIds: string[] = [];

  async function createActor(
    label: string,
    role: UserRole,
    displayName: string,
    accountStatus: AccountStatus = AccountStatus.ACTIVE
  ): Promise<TestActor> {
    const email = `${label}.p09.${runId}@campufix.test`;
    const authUserId = `auth-p09-${runId}-${label}`;
    const profile = await prisma.userProfile.create({
      data: {
        authUserId,
        email,
        displayName,
        role,
        accountStatus
      }
    });
    createdEmails.push(email);
    return {
      id: profile.id,
      authUserId,
      email,
      displayName,
      role,
      token: `token-p09-${label}-${runId}`
    };
  }

  function installMockTokenVerifier(): void {
    const actors = [
      adminActor,
      studentActor,
      otherStudentActor,
      tech1Actor,
      tech2Actor
    ].filter(Boolean);
    const byToken = new Map<string, TestActor>(
      actors.map((a) => [a.token, a])
    );

    setTokenVerifier({
      async verifyToken(token: string): Promise<User> {
        const actor = byToken.get(token);
        if (!actor) {
          throw new AppError(
            "Invalid or expired access token",
            401,
            "UNAUTHORIZED"
          );
        }
        return {
          id: actor.authUserId,
          email: actor.email,
          app_metadata: {},
          user_metadata: {},
          aud: "authenticated",
          created_at: new Date().toISOString()
        } as User;
      }
    });
  }

  beforeAll(async () => {
    resetAllRateLimiters();
    adminActor = await createActor("admin", UserRole.ADMIN, "P09 Admin User");
    studentActor = await createActor(
      "student1",
      UserRole.STUDENT,
      "P09 Confidential Reporter"
    );
    otherStudentActor = await createActor(
      "student2",
      UserRole.STUDENT,
      "P09 Second Student"
    );
    tech1Actor = await createActor(
      "tech1",
      UserRole.TECHNICIAN,
      "P09 Technician One"
    );
    tech2Actor = await createActor(
      "tech2",
      UserRole.TECHNICIAN,
      "P09 Technician Two"
    );

    installMockTokenVerifier();

    // Ensure campus hierarchy & category exist for frontend form selectors
    const engCampus = await prisma.campus.upsert({
      where: { code: "ENG" },
      update: { isActive: true },
      create: {
        name: "Engineering Faculty Campus",
        code: "ENG",
        isActive: true
      }
    });
    campusId = engCampus.id;

    const block = await prisma.block.create({
      data: {
        campusId,
        name: `P09 Block ${runId}`,
        isActive: true
      }
    });
    blockId = block.id;

    const floor = await prisma.floor.create({
      data: {
        blockId,
        name: `P09 Floor ${runId}`,
        isActive: true
      }
    });
    floorId = floor.id;

    const room = await prisma.room.create({
      data: {
        floorId,
        name: `P09 Room ${runId}`,
        isActive: true
      }
    });
    roomId = room.id;

    const category = await prisma.maintenanceCategory.create({
      data: {
        name: `P09 Category ${runId}`,
        description: "Category for P09 frontend integration tests",
        isActive: true
      }
    });
    categoryId = category.id;
  });

  afterEach(() => {
    resetAllRateLimiters();
    installMockTokenVerifier();
  });

  afterAll(async () => {
    resetTokenVerifier();
    if (createdRequestIds.length > 0) {
      await prisma.requestStatusHistory.deleteMany({
        where: { requestId: { in: createdRequestIds } }
      });
      await prisma.assignmentHistory.deleteMany({
        where: { requestId: { in: createdRequestIds } }
      });
      await prisma.maintenanceRequest.deleteMany({
        where: { id: { in: createdRequestIds } }
      });
    }
    if (roomId) {
      await prisma.room.deleteMany({ where: { id: roomId } });
    }
    if (floorId) {
      await prisma.floor.deleteMany({ where: { id: floorId } });
    }
    if (blockId) {
      await prisma.block.deleteMany({ where: { id: blockId } });
    }
    if (categoryId) {
      await prisma.maintenanceCategory.deleteMany({ where: { id: categoryId } });
    }
    if (createdEmails.length > 0) {
      const profiles = await prisma.userProfile.findMany({
        where: { email: { in: createdEmails } },
        select: { id: true }
      });
      const profileIds = profiles.map((p) => p.id);
      await prisma.invitation.deleteMany({
        where: {
          OR: [
            { email: { in: createdEmails } },
            { invitedById: { in: profileIds } }
          ]
        }
      });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: profileIds } }
      });
      await prisma.userProfile.deleteMany({
        where: { id: { in: profileIds } }
      });
    }
  });

  describe("1. Session Restoration & Profile Screen Integration", () => {
    it("restores authenticated profile via GET /api/v1/auth/me and updates displayName via PATCH /api/v1/users/me", async () => {
      const meRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${studentActor.token}`);

      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.id).toBe(studentActor.id);
      expect(meRes.body.data.user.role).toBe(UserRole.STUDENT);

      // Update displayName as used by ProfilePage.tsx
      const patchRes = await request(app)
        .patch("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({ displayName: "P09 Updated Reporter Name" });

      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.user.displayName).toBe(
        "P09 Updated Reporter Name"
      );

      // Restore original name for privacy leak assertions
      await request(app)
        .patch("/api/v1/users/me")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({ displayName: studentActor.displayName });
    });
  });

  describe("2. Complete Role-Based Frontend Workflow (STUDENT -> ADMIN -> TECHNICIAN -> ADMIN)", () => {
    it("executes the full frontend API workflow across all three roles while enforcing ownership and reporter privacy", async () => {
      // Step A: STUDENT loads reference data for LocationSelector.tsx
      const [campusesRes, blocksRes, floorsRes, roomsRes, categoriesRes] =
        await Promise.all([
          request(app)
            .get("/api/v1/campuses")
            .set("Authorization", `Bearer ${studentActor.token}`),
          request(app)
            .get(`/api/v1/campuses/${campusId}/blocks`)
            .set("Authorization", `Bearer ${studentActor.token}`),
          request(app)
            .get(`/api/v1/blocks/${blockId}/floors`)
            .set("Authorization", `Bearer ${studentActor.token}`),
          request(app)
            .get(`/api/v1/floors/${floorId}/rooms`)
            .set("Authorization", `Bearer ${studentActor.token}`),
          request(app)
            .get("/api/v1/categories")
            .set("Authorization", `Bearer ${studentActor.token}`)
        ]);

      expect(campusesRes.status).toBe(200);
      expect(blocksRes.status).toBe(200);
      expect(floorsRes.status).toBe(200);
      expect(roomsRes.status).toBe(200);
      expect(categoriesRes.status).toBe(200);

      // Step B: STUDENT submits request via RequestsPage.tsx form
      const createRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          title: "Projector ceiling mount loose in lecture hall",
          description:
            "The projector bracket in the main lecture room is vibrating and needs tightening.",
          categoryId,
          campusId,
          blockId,
          floorId,
          roomId,
          additionalLocationDetails: "Front podium ceiling area"
        });

      expect(createRes.status).toBe(201);
      const requestId = createRes.body.data.request.id as string;
      createdRequestIds.push(requestId);
      expect(createRes.body.data.request.status).toBe(RequestStatus.SUBMITTED);

      // Step C: ADMIN loads active technicians for AdminRequestWorkflowPanel.tsx
      const techListRes = await request(app)
        .get("/api/v1/users?role=TECHNICIAN&accountStatus=ACTIVE&limit=100")
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(techListRes.status).toBe(200);
      const activeTechIds = (
        techListRes.body.data.users as Array<{ id: string }>
      ).map((u) => u.id);
      expect(activeTechIds).toContain(tech1Actor.id);
      expect(activeTechIds).toContain(tech2Actor.id);

      // Step D: ADMIN reviews, sets priority, approves, assigns tech1, then reassigns to tech2
      const reviewRes = await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ note: "Reviewed by facilities admin via AdminRequestWorkflowPanel" });
      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.data.request.status).toBe(
        RequestStatus.UNDER_REVIEW
      );
      expect(reviewRes.body.data.request.requester.email).toBe(
        studentActor.email
      );

      const priorityRes = await request(app)
        .patch(`/api/v1/requests/${requestId}/priority`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ priority: RequestPriority.HIGH });
      expect(priorityRes.status).toBe(200);
      expect(priorityRes.body.data.request.priority).toBe(RequestPriority.HIGH);

      const approveRes = await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          note: "Approved for immediate technician dispatch",
          priority: RequestPriority.URGENT
        });
      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.request.status).toBe(RequestStatus.APPROVED);
      expect(approveRes.body.data.request.priority).toBe(
        RequestPriority.URGENT
      );

      const assignRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          technicianId: tech1Actor.id,
          note: "Initial assignment to Technician One"
        });
      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(assignRes.body.data.request.assignedTechnicianId).toBe(
        tech1Actor.id
      );

      const reassignRes = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          technicianId: tech2Actor.id,
          note: "Reassigned to Technician Two for AV mount tools"
        });
      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(reassignRes.body.data.request.assignedTechnicianId).toBe(
        tech2Actor.id
      );

      // Step E: TECHNICIAN (tech2) views assigned requests, starts work, and resolves with resolutionNotes
      const techAssignedListRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${tech2Actor.token}`);
      expect(techAssignedListRes.status).toBe(200);

      const serializedList = JSON.stringify(techAssignedListRes.body);
      expect(serializedList).not.toContain(studentActor.email);
      expect(serializedList).not.toContain(studentActor.displayName);
      expect(serializedList).not.toContain(studentActor.id);
      expect(serializedList).not.toContain("requester");

      const startRes = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech2Actor.token}`)
        .send({ note: "Arrived at lecture hall with ladder and torque wrench" });
      expect(startRes.status).toBe(200);
      expect(startRes.body.data.request.status).toBe(RequestStatus.IN_PROGRESS);

      // Once IN_PROGRESS, STUDENT cancellation is rejected by backend
      const lateCancelRes = await request(app)
        .post(`/api/v1/requests/${requestId}/cancel`)
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({ note: "Trying to cancel after work started" });
      expect(lateCancelRes.status).toBe(400);
      expect(lateCancelRes.body.error.code).toBe("INVALID_STATUS_TRANSITION");

      // Technician resolves without resolutionNotes -> rejected with 400 VALIDATION_ERROR
      const invalidResolveRes = await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech2Actor.token}`)
        .send({ resolutionNotes: "   " });
      expect(invalidResolveRes.status).toBe(400);
      expect(invalidResolveRes.body.error.code).toBe("VALIDATION_ERROR");

      // Technician resolves with valid resolutionNotes
      const resolveRes = await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech2Actor.token}`)
        .send({
          resolutionNotes:
            "Replaced worn M8 anchor bolts and tightened ceiling mount bracket.",
          note: "Mount tested and secure"
        });
      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.request.status).toBe(RequestStatus.RESOLVED);
      expect(resolveRes.body.data.request.resolutionNotes).toBe(
        "Replaced worn M8 anchor bolts and tightened ceiling mount bracket."
      );
      expect(resolveRes.body.data.request.resolvedAt).toBeTruthy();
      expect(resolveRes.body.data.request.closedAt).toBeNull();

      // Verify technician response has zero reporter identity
      const serializedResolve = JSON.stringify(resolveRes.body);
      expect(serializedResolve).not.toContain(studentActor.email);
      expect(serializedResolve).not.toContain(studentActor.displayName);
      expect(serializedResolve).not.toContain(studentActor.id);
      expect(serializedResolve).not.toContain("requester");

      // Step F: RESOLVED is the final successful state; post-resolution /close is rejected
      const closeRes = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ note: "Attempted post-resolution transition." });
      expect(closeRes.status).toBe(400);
      expect(closeRes.body.error.code).toBe("INVALID_STATUS_TRANSITION");

      const adminDetailRes = await request(app)
        .get(`/api/v1/requests/${requestId}`)
        .set("Authorization", `Bearer ${adminActor.token}`);
      expect(adminDetailRes.status).toBe(200);
      expect(adminDetailRes.body.data.request.status).toBe(RequestStatus.RESOLVED);
      expect(adminDetailRes.body.data.request.closedAt).toBeNull();
      expect(adminDetailRes.body.data.request.statusHistories.length).toBe(7);
      expect(adminDetailRes.body.data.request.assignmentHistories.length).toBe(2);
    });
  });

  describe("3. Admin User Directory & Technician Invitation UI Endpoints", () => {
    it("allows ADMIN to create technician invitations and validate invitation tokens for AcceptInvitationPage", async () => {
      const inviteEmail = `invited.tech.p09.${runId}@campufix.test`;
      createdEmails.push(inviteEmail);

      const createInvRes = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ email: inviteEmail });

      expect(createInvRes.status).toBe(201);
      expect(createInvRes.body.data.invitation.email).toBe(inviteEmail);
      expect(createInvRes.body.data.invitation.role).toBe(UserRole.TECHNICIAN);

      // Non-admin cannot access user directory or create technician invitations
      const studentUsersRes = await request(app)
        .get("/api/v1/users")
        .set("Authorization", `Bearer ${studentActor.token}`);
      expect(studentUsersRes.status).toBe(403);

      const techInviteRes = await request(app)
        .post("/api/v1/admin/invitations")
        .set("Authorization", `Bearer ${tech1Actor.token}`)
        .send({ email: `unauth.${runId}@campufix.test` });
      expect(techInviteRes.status).toBe(403);
    });
  });
});

