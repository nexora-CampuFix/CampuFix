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

describe("CampuFix - P08 Request Workflow (Review, Approval, Rejection, Priority, Assignment, Reassignment, Progress, Resolution & Closure)", () => {
  let adminActor: TestActor;
  let studentA: TestActor;
  let studentB: TestActor;
  let tech1: TestActor;
  let tech2: TestActor;
  let suspendedTech: TestActor;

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
    const email = `${label}.${runId}@campufix.test`;
    const authUserId = `auth-${runId}-${label}`;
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
      token: `token-${label}-${runId}`
    };
  }

  function installMockTokenVerifier(): void {
    const actors = [
      adminActor,
      studentA,
      studentB,
      tech1,
      tech2,
      suspendedTech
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

  async function submitFreshRequestAsStudentA(
    titleSuffix: string
  ): Promise<string> {
    const res = await request(app)
      .post("/api/v1/requests")
      .set("Authorization", `Bearer ${studentA.token}`)
      .send({
        title: `P08 ${titleSuffix} (${runId})`,
        description: `Testing workflow transition for ${titleSuffix}.`,
        categoryId,
        campusId,
        blockId,
        floorId,
        roomId,
        additionalLocationDetails: "Near main panel"
      });
    expect(res.status).toBe(201);
    const reqId = res.body.data.request.id as string;
    createdRequestIds.push(reqId);
    return reqId;
  }

  beforeAll(async () => {
    adminActor = await createActor("p08admin", UserRole.ADMIN, "P08 Admin");
    studentA = await createActor(
      "p08studenta",
      UserRole.STUDENT_STAFF,
      "P08SecretReporterAlice"
    );
    studentB = await createActor(
      "p08studentb",
      UserRole.STUDENT_STAFF,
      "P08SecretReporterBob"
    );
    tech1 = await createActor("p08tech1", UserRole.TECHNICIAN, "P08 Tech One");
    tech2 = await createActor("p08tech2", UserRole.TECHNICIAN, "P08 Tech Two");
    suspendedTech = await createActor(
      "p08techsusp",
      UserRole.TECHNICIAN,
      "P08 Suspended Tech",
      AccountStatus.SUSPENDED
    );

    const campus = await prisma.campus.create({
      data: {
        name: `P08 Engineering Campus ${runId}`,
        code: `P08-ENG-${runId}`,
        isActive: true
      }
    });
    campusId = campus.id;

    const block = await prisma.block.create({
      data: {
        campusId,
        name: "Block W1",
        isActive: true
      }
    });
    blockId = block.id;

    const floor = await prisma.floor.create({
      data: {
        blockId,
        name: "Floor 1",
        isActive: true
      }
    });
    floorId = floor.id;

    const room = await prisma.room.create({
      data: {
        floorId,
        name: "Lab 105",
        isActive: true
      }
    });
    roomId = room.id;

    const category = await prisma.maintenanceCategory.create({
      data: {
        name: `P08 HVAC & Electrical ${runId}`,
        description: "HVAC and electrical maintenance",
        isActive: true
      }
    });
    categoryId = category.id;
  });

  afterEach(() => {
    resetTokenVerifier();
    resetAllRateLimiters();
  });

  afterAll(async () => {
    resetTokenVerifier();
    resetAllRateLimiters();

    const actorIds = [
      adminActor?.id,
      studentA?.id,
      studentB?.id,
      tech1?.id,
      tech2?.id,
      suspendedTech?.id
    ].filter(Boolean) as string[];

    await prisma.assignmentHistory.deleteMany({
      where: {
        OR: [
          { requestId: { in: createdRequestIds } },
          { request: { requesterId: { in: actorIds } } }
        ]
      }
    });

    await prisma.requestStatusHistory.deleteMany({
      where: {
        OR: [
          { requestId: { in: createdRequestIds } },
          { request: { requesterId: { in: actorIds } } }
        ]
      }
    });

    await prisma.maintenanceRequest.deleteMany({
      where: {
        OR: [
          { id: { in: createdRequestIds } },
          { requesterId: { in: actorIds } }
        ]
      }
    });

    if (campusId) {
      await prisma.campus.deleteMany({ where: { id: campusId } });
    }

    if (categoryId) {
      await prisma.maintenanceCategory.deleteMany({
        where: { id: categoryId }
      });
    }

    await prisma.auditLog.deleteMany({
      where: {
        actorUserId: { in: actorIds }
      }
    });

    if (createdEmails.length > 0) {
      await prisma.userProfile.deleteMany({
        where: { email: { in: createdEmails } }
      });
    }
  });

  describe("1. Complete Valid Lifecycle: Submitted -> Under Review -> Approved -> Priority -> Assigned -> Reassigned -> In Progress -> Resolved -> Closed", () => {
    it("executes the complete lifecycle end-to-end, preserves status & assignment history, persists resolution notes, and enforces reporter privacy for technicians", async () => {
      installMockTokenVerifier();

      // Step 1: Student A submits request -> starts as SUBMITTED
      const requestId = await submitFreshRequestAsStudentA(
        "Complete Lifecycle Lab AC Unit"
      );

      // Step 2: Admin moves SUBMITTED -> UNDER_REVIEW (also tests ignoring spoofed status in body)
      const reviewRes = await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          note: "Reviewing AC compressor issue",
          status: RequestStatus.CLOSED
        });

      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.data.request.status).toBe(
        RequestStatus.UNDER_REVIEW
      );

      // Step 3: Admin approves UNDER_REVIEW -> APPROVED
      const approveRes = await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          note: "Approved for immediate HVAC dispatch"
        });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.request.status).toBe(RequestStatus.APPROVED);

      // Step 4: Admin sets priority (LOW -> URGENT)
      for (const prio of [
        RequestPriority.LOW,
        RequestPriority.MEDIUM,
        RequestPriority.HIGH,
        RequestPriority.URGENT
      ]) {
        const prioRes = await request(app)
          .patch(`/api/v1/requests/${requestId}/priority`)
          .set("Authorization", `Bearer ${adminActor.token}`)
          .send({ priority: prio });

        expect(prioRes.status).toBe(200);
        expect(prioRes.body.data.request.priority).toBe(prio);
      }

      // Step 5: Admin assigns tech1 (APPROVED -> ASSIGNED)
      const assignRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          technicianId: tech1.id,
          note: "Initial assignment to Tech One"
        });

      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(assignRes.body.data.request.assignedTechnicianId).toBe(tech1.id);
      expect(assignRes.body.data.request.assignedTechnician).toEqual({
        id: tech1.id,
        displayName: tech1.displayName
      });

      // Step 6: Admin reassigns from tech1 to tech2 (ASSIGNED -> ASSIGNED)
      const reassignRes = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          technicianId: tech2.id,
          note: "Reassigned to Tech Two for HVAC certification"
        });

      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(reassignRes.body.data.request.assignedTechnicianId).toBe(tech2.id);
      expect(reassignRes.body.data.request.assignedTechnician).toEqual({
        id: tech2.id,
        displayName: tech2.displayName
      });

      // Verify exactly one active technician assignment exists: tech1 can no longer view or start the request
      const tech1BlockedView = await request(app)
        .get(`/api/v1/requests/${requestId}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(tech1BlockedView.status).toBe(403);

      const tech1BlockedStart = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();
      expect(tech1BlockedStart.status).toBe(403);

      // Step 7: Assigned tech2 starts work (ASSIGNED -> IN_PROGRESS)
      const startRes = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech2.token}`)
        .send({
          note: "On site inspecting compressor relay",
          status: RequestStatus.CLOSED
        });

      expect(startRes.status).toBe(200);
      expect(startRes.body.data.request.status).toBe(
        RequestStatus.IN_PROGRESS
      );
      // Verify technician response contains zero reporter identity
      const startSerialized = JSON.stringify(startRes.body);
      expect(startSerialized).not.toContain("requesterId");
      expect(startSerialized).not.toContain("requester");
      expect(startSerialized).not.toContain(studentA.id);
      expect(startSerialized).not.toContain(studentA.email);
      expect(startSerialized).not.toContain(studentA.displayName);

      // Step 8: Assigned tech2 resolves work (IN_PROGRESS -> RESOLVED, NOT CLOSED)
      const resolveRes = await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech2.token}`)
        .send({
          resolutionNotes:
            "Replaced faulty starter capacitor and verified cooling output at 18C.",
          note: "Work completed and tested",
          status: RequestStatus.CLOSED
        });

      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.request.status).toBe(RequestStatus.RESOLVED);
      expect(resolveRes.body.data.request.status).not.toBe(
        RequestStatus.CLOSED
      );
      expect(resolveRes.body.data.request.resolutionNotes).toBe(
        "Replaced faulty starter capacitor and verified cooling output at 18C."
      );
      expect(resolveRes.body.data.request.resolvedAt).toBeTruthy();
      expect(resolveRes.body.data.request.closedAt).toBeNull();

      // Verify technician resolve response contains zero reporter identity
      const resolveSerialized = JSON.stringify(resolveRes.body);
      expect(resolveSerialized).not.toContain("requesterId");
      expect(resolveSerialized).not.toContain("requester");
      expect(resolveSerialized).not.toContain(studentA.id);
      expect(resolveSerialized).not.toContain(studentA.email);
      expect(resolveSerialized).not.toContain(studentA.displayName);

      // Step 9: Technician CANNOT close a resolved request (403 FORBIDDEN)
      const techCloseAttempt = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${tech2.token}`)
        .send({ note: "Technician trying to close" });
      expect(techCloseAttempt.status).toBe(403);
      expect(techCloseAttempt.body.error.code).toBe("FORBIDDEN");

      // Step 10: Admin verifies resolved work and closes request (RESOLVED -> CLOSED)
      const closeRes = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ note: "Inspected lab cooling and verified resolution" });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.request.status).toBe(RequestStatus.CLOSED);
      expect(closeRes.body.data.request.closedAt).toBeTruthy();
      expect(closeRes.body.data.request.resolutionNotes).toBe(
        "Replaced faulty starter capacitor and verified cooling output at 18C."
      );

      // Step 11: Verify complete status history and assignment history preservation
      const statusHistRes = await request(app)
        .get(`/api/v1/requests/${requestId}/status-history`)
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(statusHistRes.status).toBe(200);
      const statusHistory = statusHistRes.body.data.statusHistory;
      expect(
        statusHistory.map((h: { previousStatus: string | null; newStatus: string }) => ({
          previousStatus: h.previousStatus,
          newStatus: h.newStatus
        }))
      ).toEqual([
        { previousStatus: null, newStatus: RequestStatus.SUBMITTED },
        {
          previousStatus: RequestStatus.SUBMITTED,
          newStatus: RequestStatus.UNDER_REVIEW
        },
        {
          previousStatus: RequestStatus.UNDER_REVIEW,
          newStatus: RequestStatus.APPROVED
        },
        {
          previousStatus: RequestStatus.APPROVED,
          newStatus: RequestStatus.ASSIGNED
        },
        {
          previousStatus: RequestStatus.ASSIGNED,
          newStatus: RequestStatus.ASSIGNED
        },
        {
          previousStatus: RequestStatus.ASSIGNED,
          newStatus: RequestStatus.IN_PROGRESS
        },
        {
          previousStatus: RequestStatus.IN_PROGRESS,
          newStatus: RequestStatus.RESOLVED
        },
        {
          previousStatus: RequestStatus.RESOLVED,
          newStatus: RequestStatus.CLOSED
        }
      ]);

      const assignHistRes = await request(app)
        .get(`/api/v1/requests/${requestId}/assignment-history`)
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(assignHistRes.status).toBe(200);
      const assignmentHistory = assignHistRes.body.data.assignmentHistory;
      expect(assignmentHistory).toHaveLength(2);
      expect(assignmentHistory[0]).toMatchObject({
        requestId,
        actorUserId: adminActor.id,
        previousTechnicianId: null,
        previousTechnician: null,
        newTechnicianId: tech1.id,
        newTechnician: {
          id: tech1.id,
          displayName: tech1.displayName
        }
      });
      expect(assignmentHistory[1]).toMatchObject({
        requestId,
        actorUserId: adminActor.id,
        previousTechnicianId: tech1.id,
        previousTechnician: {
          id: tech1.id,
          displayName: tech1.displayName
        },
        newTechnicianId: tech2.id,
        newTechnician: {
          id: tech2.id,
          displayName: tech2.displayName
        }
      });

      // Step 12: Student A can view own closed request and see status & resolution notes
      const studentDetailRes = await request(app)
        .get(`/api/v1/requests/${requestId}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(studentDetailRes.status).toBe(200);
      expect(studentDetailRes.body.data.request).toMatchObject({
        id: requestId,
        status: RequestStatus.CLOSED,
        priority: RequestPriority.URGENT,
        resolutionNotes:
          "Replaced faulty starter capacitor and verified cooling output at 18C."
      });
    });

    it("supports administrative rejection from UNDER_REVIEW and SUBMITTED and records history", async () => {
      installMockTokenVerifier();

      // Reject from UNDER_REVIEW
      const req1Id = await submitFreshRequestAsStudentA(
        "Reject from UNDER_REVIEW"
      );
      const reviewRes = await request(app)
        .post(`/api/v1/requests/${req1Id}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(reviewRes.status).toBe(200);

      const reject1Res = await request(app)
        .post(`/api/v1/requests/${req1Id}/reject`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ note: "Duplicate of existing scheduled facility upgrade" });

      expect(reject1Res.status).toBe(200);
      expect(reject1Res.body.data.request.status).toBe(RequestStatus.REJECTED);
      const histories1 = reject1Res.body.data.request.statusHistories;
      expect(histories1[histories1.length - 1]).toMatchObject({
        previousStatus: RequestStatus.UNDER_REVIEW,
        newStatus: RequestStatus.REJECTED,
        note: "Duplicate of existing scheduled facility upgrade"
      });

      // Reject directly from SUBMITTED
      const req2Id = await submitFreshRequestAsStudentA(
        "Reject from SUBMITTED"
      );
      const reject2Res = await request(app)
        .post(`/api/v1/requests/${req2Id}/reject`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ reason: "Out of campus maintenance scope" });

      expect(reject2Res.status).toBe(200);
      expect(reject2Res.body.data.request.status).toBe(RequestStatus.REJECTED);
      const histories2 = reject2Res.body.data.request.statusHistories;
      expect(histories2[histories2.length - 1]).toMatchObject({
        previousStatus: RequestStatus.SUBMITTED,
        newStatus: RequestStatus.REJECTED,
        note: "Out of campus maintenance scope"
      });
    });

    it("supports reassignment while IN_PROGRESS (resetting status to ASSIGNED for the new technician to start work)", async () => {
      installMockTokenVerifier();

      const requestId = await submitFreshRequestAsStudentA(
        "Reassign from IN_PROGRESS"
      );

      await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();

      // Reassign from tech1 (while IN_PROGRESS) to tech2
      const reassignRes = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          technicianId: tech2.id,
          note: "Tech One called away; handing over to Tech Two"
        });

      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(reassignRes.body.data.request.assignedTechnicianId).toBe(tech2.id);

      // Tech 2 can now start and resolve the reassigned request
      const start2Res = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech2.token}`)
        .send();
      expect(start2Res.status).toBe(200);
      expect(start2Res.body.data.request.status).toBe(
        RequestStatus.IN_PROGRESS
      );
    });
  });

  describe("2. Invalid Workflow Transitions & Input Validation", () => {
    it("rejects invalid transitions for /review, /approve, /reject, /priority, /assign, /reassign, /start, /resolve, and /close with 400 INVALID_STATUS_TRANSITION", async () => {
      installMockTokenVerifier();

      const requestId = await submitFreshRequestAsStudentA(
        "Invalid Transitions Check"
      );

      // While status is SUBMITTED:
      // - /approve must fail (must go through UNDER_REVIEW first)
      const approveFromSubmitted = await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(approveFromSubmitted.status).toBe(400);
      expect(approveFromSubmitted.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /assign must fail from SUBMITTED
      const assignFromSubmitted = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(assignFromSubmitted.status).toBe(400);
      expect(assignFromSubmitted.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /reassign must fail from SUBMITTED
      const reassignFromSubmitted = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(reassignFromSubmitted.status).toBe(400);
      expect(reassignFromSubmitted.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /close must fail from SUBMITTED
      const closeFromSubmitted = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(closeFromSubmitted.status).toBe(400);
      expect(closeFromSubmitted.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to UNDER_REVIEW
      await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();

      // While UNDER_REVIEW:
      // - /review again must fail
      const reviewFromUnderReview = await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(reviewFromUnderReview.status).toBe(400);
      expect(reviewFromUnderReview.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /assign from UNDER_REVIEW must fail
      const assignFromUnderReview = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(assignFromUnderReview.status).toBe(400);
      expect(assignFromUnderReview.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to APPROVED
      await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();

      // While APPROVED:
      // - /approve again must fail
      const approveFromApproved = await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(approveFromApproved.status).toBe(400);
      expect(approveFromApproved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /reject from APPROVED must fail
      const rejectFromApproved = await request(app)
        .post(`/api/v1/requests/${requestId}/reject`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(rejectFromApproved.status).toBe(400);
      expect(rejectFromApproved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /reassign from APPROVED (before initial assignment) must fail
      const reassignFromApproved = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(reassignFromApproved.status).toBe(400);
      expect(reassignFromApproved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to ASSIGNED (to tech1)
      await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });

      // While ASSIGNED:
      // - /assign again must fail (must use /reassign)
      const assignFromAssigned = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech2.id });
      expect(assignFromAssigned.status).toBe(400);
      expect(assignFromAssigned.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /resolve from ASSIGNED (before /start) must fail
      const resolveFromAssigned = await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send({ resolutionNotes: "Attempting to resolve before starting" });
      expect(resolveFromAssigned.status).toBe(400);
      expect(resolveFromAssigned.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /close from ASSIGNED must fail
      const closeFromAssigned = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(closeFromAssigned.status).toBe(400);
      expect(closeFromAssigned.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to IN_PROGRESS
      await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();

      // While IN_PROGRESS:
      // - /start again must fail
      const startFromInProgress = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();
      expect(startFromInProgress.status).toBe(400);
      expect(startFromInProgress.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /close from IN_PROGRESS (before RESOLVED) must fail
      const closeFromInProgress = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(closeFromInProgress.status).toBe(400);
      expect(closeFromInProgress.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to RESOLVED
      await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send({ resolutionNotes: "Replaced fuse and tested circuit." });

      // While RESOLVED:
      // - /resolve again must fail
      const resolveFromResolved = await request(app)
        .post(`/api/v1/requests/${requestId}/resolve`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send({ resolutionNotes: "Trying to resolve twice." });
      expect(resolveFromResolved.status).toBe(400);
      expect(resolveFromResolved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /start from RESOLVED must fail
      const startFromResolved = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();
      expect(startFromResolved.status).toBe(400);
      expect(startFromResolved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /reassign from RESOLVED must fail
      const reassignFromResolved = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech2.id });
      expect(reassignFromResolved.status).toBe(400);
      expect(reassignFromResolved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // - /priority from RESOLVED must fail
      const priorityFromResolved = await request(app)
        .patch(`/api/v1/requests/${requestId}/priority`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ priority: RequestPriority.LOW });
      expect(priorityFromResolved.status).toBe(400);
      expect(priorityFromResolved.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );

      // Move to CLOSED
      await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();

      // While CLOSED:
      // - /close again must fail
      const closeFromClosed = await request(app)
        .post(`/api/v1/requests/${requestId}/close`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      expect(closeFromClosed.status).toBe(400);
      expect(closeFromClosed.body.error.code).toBe(
        "INVALID_STATUS_TRANSITION"
      );
    });

    it("validates technician assignment rules and resolution notes input", async () => {
      installMockTokenVerifier();

      const requestId = await submitFreshRequestAsStudentA(
        "Assignment & Resolution Validation"
      );
      await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();

      // Cannot assign a STUDENT_STAFF user as technician
      const assignStudentRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: studentB.id });
      expect(assignStudentRes.status).toBe(400);
      expect(assignStudentRes.body.error.code).toBe("INVALID_TECHNICIAN");

      // Cannot assign an ADMIN user as technician
      const assignAdminRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: adminActor.id });
      expect(assignAdminRes.status).toBe(400);
      expect(assignAdminRes.body.error.code).toBe("INVALID_TECHNICIAN");

      // Cannot assign a SUSPENDED technician
      const assignSuspendedRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: suspendedTech.id });
      expect(assignSuspendedRes.status).toBe(400);
      expect(assignSuspendedRes.body.error.code).toBe("INVALID_TECHNICIAN");

      // Cannot assign a non-existent UUID
      const assignMissingRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: "00000000-0000-4000-8000-000000000077" });
      expect(assignMissingRes.status).toBe(400);
      expect(assignMissingRes.body.error.code).toBe("INVALID_TECHNICIAN");

      // Valid assignment to tech1
      const assignValidRes = await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(assignValidRes.status).toBe(200);

      // Cannot reassign to the exact same technician (tech1)
      const reassignSameRes = await request(app)
        .post(`/api/v1/requests/${requestId}/reassign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });
      expect(reassignSameRes.status).toBe(400);
      expect(reassignSameRes.body.error.code).toBe("INVALID_TECHNICIAN");

      // Start work as tech1
      await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();

      // Missing or whitespace-only resolutionNotes must be rejected with 400 VALIDATION_ERROR
      for (const invalidBody of [{}, { resolutionNotes: "" }, { resolutionNotes: "   " }]) {
        const badResolve = await request(app)
          .post(`/api/v1/requests/${requestId}/resolve`)
          .set("Authorization", `Bearer ${tech1.token}`)
          .send(invalidBody);
        expect(badResolve.status).toBe(400);
        expect(badResolve.body.error.code).toBe("VALIDATION_ERROR");
      }

      // Invalid priority value must be rejected with 400 VALIDATION_ERROR
      const badPriority = await request(app)
        .patch(`/api/v1/requests/${requestId}/priority`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ priority: "CRITICAL" });
      expect(badPriority.status).toBe(400);
      expect(badPriority.body.error.code).toBe("VALIDATION_ERROR");
    });
  });

  describe("3. Unauthorized Workflow Transitions Across All Roles", () => {
    it("rejects unauthenticated requests on all workflow endpoints with 401 UNAUTHORIZED", async () => {
      const dummyId = "00000000-0000-4000-8000-000000000001";
      const endpoints = [
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/review` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/approve` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/reject` },
        { method: "patch" as const, path: `/api/v1/requests/${dummyId}/priority` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/assign` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/reassign` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/start` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/resolve` },
        { method: "post" as const, path: `/api/v1/requests/${dummyId}/close` }
      ];

      for (const ep of endpoints) {
        const res = await request(app)[ep.method](ep.path).send({});
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("UNAUTHORIZED");
      }
    });

    it("rejects STUDENT_STAFF and TECHNICIAN from all admin-only workflow actions (review, approve, reject, priority, assign, reassign, close) with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      const requestId = await submitFreshRequestAsStudentA(
        "Admin-Only Workflow Protection"
      );

      const adminEndpoints = [
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/review`,
          body: {}
        },
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/approve`,
          body: {}
        },
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/reject`,
          body: {}
        },
        {
          method: "patch" as const,
          path: `/api/v1/requests/${requestId}/priority`,
          body: { priority: RequestPriority.HIGH }
        },
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/assign`,
          body: { technicianId: tech1.id }
        },
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/reassign`,
          body: { technicianId: tech2.id }
        },
        {
          method: "post" as const,
          path: `/api/v1/requests/${requestId}/close`,
          body: {}
        }
      ];

      for (const caller of [studentA, studentB, tech1, tech2]) {
        for (const ep of adminEndpoints) {
          const res = await request(app)
            [ep.method](ep.path)
            .set("Authorization", `Bearer ${caller.token}`)
            .send(ep.body);
          expect(res.status).toBe(403);
          expect(res.body.error.code).toBe("FORBIDDEN");
        }
      }
    });

    it("rejects ADMIN, STUDENT_STAFF, and unassigned TECHNICIAN from technician-only actions (start, resolve) with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      const requestId = await submitFreshRequestAsStudentA(
        "Technician Assignment Enforcement"
      );

      await request(app)
        .post(`/api/v1/requests/${requestId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      await request(app)
        .post(`/api/v1/requests/${requestId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send();
      await request(app)
        .post(`/api/v1/requests/${requestId}/assign`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ technicianId: tech1.id });

      // Request is assigned to tech1 -> studentA, studentB, adminActor, and tech2 must all get 403 FORBIDDEN on /start and /resolve
      for (const unauthorizedCaller of [studentA, studentB, adminActor, tech2]) {
        const startRes = await request(app)
          .post(`/api/v1/requests/${requestId}/start`)
          .set("Authorization", `Bearer ${unauthorizedCaller.token}`)
          .send();
        expect(startRes.status).toBe(403);
        expect(startRes.body.error.code).toBe("FORBIDDEN");

        const resolveRes = await request(app)
          .post(`/api/v1/requests/${requestId}/resolve`)
          .set("Authorization", `Bearer ${unauthorizedCaller.token}`)
          .send({ resolutionNotes: "Unauthorized resolution attempt" });
        expect(resolveRes.status).toBe(403);
        expect(resolveRes.body.error.code).toBe("FORBIDDEN");
      }

      // Now tech1 starts work -> still only tech1 can resolve
      const validStart = await request(app)
        .post(`/api/v1/requests/${requestId}/start`)
        .set("Authorization", `Bearer ${tech1.token}`)
        .send();
      expect(validStart.status).toBe(200);

      for (const unauthorizedCaller of [studentA, studentB, adminActor, tech2]) {
        const resolveRes = await request(app)
          .post(`/api/v1/requests/${requestId}/resolve`)
          .set("Authorization", `Bearer ${unauthorizedCaller.token}`)
          .send({ resolutionNotes: "Unauthorized resolution attempt while IN_PROGRESS" });
        expect(resolveRes.status).toBe(403);
        expect(resolveRes.body.error.code).toBe("FORBIDDEN");
      }
    });
  });
});

