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
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import { getSupabaseAdminClient } from "../src/config/supabase.js";
import { resetTokenVerifier } from "../src/modules/auth/auth.service.js";
import { setMailTransport } from "../src/modules/email/email.service.js";
import { resetAllRateLimiters } from "../src/middleware/rateLimiter.js";

vi.setConfig({ testTimeout: 120000, hookTimeout: 90000 });

const app = createApp();
const runId = Date.now().toString(36);
const TEST_PASSWORD = "CampuFixE2E!2026Pass";

interface LiveTestAccount {
  id: string;
  authUserId: string;
  email: string;
  displayName: string;
  role: UserRole;
  password: string;
  accessToken: string;
}

describe("CampuFix - P10 End-to-End Verification and Security Suite", () => {
  let studentA: LiveTestAccount;
  let studentB: LiveTestAccount;
  let adminAccount: LiveTestAccount;
  let technicianA: LiveTestAccount;
  let technicianB: LiveTestAccount;

  let campusId: string;
  let blockId: string;
  let floorId: string;
  let roomId: string;
  let categoryId: string;

  const createdAuthUserIds: string[] = [];
  const createdEmails: string[] = [];
  const createdRequestIds: string[] = [];

  async function createAdminTestAccount(
    label: string,
    displayName: string
  ): Promise<LiveTestAccount> {
    const email = `${label}.p10.${runId}@example.com`;
    createdEmails.push(email);

    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password: TEST_PASSWORD,
      email_confirm: true,
      user_metadata: { display_name: displayName }
    });

    if (error || !data.user) {
      throw new Error(
        `Failed to create Supabase admin test user: ${error?.message ?? "unknown"}`
      );
    }

    createdAuthUserIds.push(data.user.id);

    const profile = await prisma.userProfile.create({
      data: {
        authUserId: data.user.id,
        email,
        displayName,
        role: UserRole.ADMIN,
        accountStatus: AccountStatus.ACTIVE
      }
    });

    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: TEST_PASSWORD });

    expect(loginRes.status).toBe(200);

    return {
      id: profile.id,
      authUserId: profile.authUserId,
      email,
      displayName,
      role: UserRole.ADMIN,
      password: TEST_PASSWORD,
      accessToken: loginRes.body.data.session.accessToken as string
    };
  }

  async function inviteAndAcceptTechnician(
    label: string,
    displayName: string,
    adminBearerToken: string
  ): Promise<LiveTestAccount> {
    const email = `${label}.p10.${runId}@example.com`;
    createdEmails.push(email);

    // Stub mail transport so inviteUrl is returned directly in non-production
    setMailTransport({
      async send() {
        throw new Error("stubbed for local E2E test token extraction");
      }
    });

    const inviteRes = await request(app)
      .post("/api/v1/admin/invitations")
      .set("Authorization", `Bearer ${adminBearerToken}`)
      .send({ email });

    expect(inviteRes.status).toBe(201);
    expect(inviteRes.body.data.invitation.role).toBe(UserRole.TECHNICIAN);
    const inviteUrl = inviteRes.body.data.inviteUrl as string;
    expect(typeof inviteUrl).toBe("string");

    const token = new URL(inviteUrl).searchParams.get("token");
    expect(token).toBeTruthy();

    // Validate token via public endpoint
    const validateRes = await request(app)
      .get("/api/v1/auth/invitations/validate")
      .query({ token });
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.data).toEqual({
      email,
      role: UserRole.TECHNICIAN
    });

    // Accept invitation and set password
    const acceptRes = await request(app)
      .post("/api/v1/auth/invitations/accept")
      .send({
        token,
        password: TEST_PASSWORD,
        displayName
      });
    expect(acceptRes.status).toBe(201);
    expect(acceptRes.body.data.user.role).toBe(UserRole.TECHNICIAN);

    const createdUser = acceptRes.body.data.user as {
      id: string;
      authUserId: string;
    };
    createdAuthUserIds.push(createdUser.authUserId);

    // Technician logs in with own credentials
    const loginRes = await request(app)
      .post("/api/v1/auth/login")
      .send({ email, password: TEST_PASSWORD });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.profile.role).toBe(UserRole.TECHNICIAN);

    return {
      id: createdUser.id,
      authUserId: createdUser.authUserId,
      email,
      displayName,
      role: UserRole.TECHNICIAN,
      password: TEST_PASSWORD,
      accessToken: loginRes.body.data.session.accessToken as string
    };
  }

  beforeAll(async () => {
    resetTokenVerifier();
    resetAllRateLimiters();

    // Ensure reference data exists (seeded campuses + test hierarchy + category)
    const engCampus = await prisma.campus.upsert({
      where: { code: "ENG" },
      update: { name: "Engineering Faculty Campus", isActive: true },
      create: {
        name: "Engineering Faculty Campus",
        code: "ENG",
        isActive: true
      }
    });
    campusId = engCampus.id;

    await prisma.campus.upsert({
      where: { code: "MAIN" },
      update: { name: "Main Campus", isActive: true },
      create: {
        name: "Main Campus",
        code: "MAIN",
        isActive: true
      }
    });

    const block = await prisma.block.create({
      data: {
        campusId,
        name: `P10 Engineering Block ${runId}`,
        isActive: true
      }
    });
    blockId = block.id;

    const floor = await prisma.floor.create({
      data: {
        blockId,
        name: `P10 Floor 2 ${runId}`,
        isActive: true
      }
    });
    floorId = floor.id;

    const room = await prisma.room.create({
      data: {
        floorId,
        name: `P10 Lecture Room 204 ${runId}`,
        isActive: true
      }
    });
    roomId = room.id;

    const category = await prisma.maintenanceCategory.create({
      data: {
        name: `P10 Electrical & Lighting ${runId}`,
        description: "E2E verification category for electrical and lighting issues",
        isActive: true
      }
    });
    categoryId = category.id;

    // Prepare Administrator account and invite Technician A & Technician B
    adminAccount = await createAdminTestAccount(
      "admin",
      "P10 Facilities Administrator"
    );
    technicianA = await inviteAndAcceptTechnician(
      "techa",
      "P10 Technician Alpha",
      adminAccount.accessToken
    );
    technicianB = await inviteAndAcceptTechnician(
      "techb",
      "P10 Technician Bravo",
      adminAccount.accessToken
    );
  });

  afterEach(() => {
    resetTokenVerifier();
    resetAllRateLimiters();
    setMailTransport(null);
  });

  afterAll(async () => {
    resetTokenVerifier();
    resetAllRateLimiters();
    setMailTransport(null);

    if (createdRequestIds.length > 0) {
      await prisma.assignmentHistory.deleteMany({
        where: { requestId: { in: createdRequestIds } }
      });
      await prisma.requestStatusHistory.deleteMany({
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

      await prisma.assignmentHistory.deleteMany({
        where: {
          OR: [
            { actorUserId: { in: profileIds } },
            { previousTechnicianId: { in: profileIds } },
            { newTechnicianId: { in: profileIds } }
          ]
        }
      });
      await prisma.requestStatusHistory.deleteMany({
        where: { actorUserId: { in: profileIds } }
      });
      await prisma.maintenanceRequest.deleteMany({
        where: { requesterId: { in: profileIds } }
      });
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

    if (createdAuthUserIds.length > 0) {
      try {
        const supabaseAdmin = getSupabaseAdminClient();
        for (const uid of createdAuthUserIds) {
          await supabaseAdmin.auth.admin.deleteUser(uid).catch(() => undefined);
        }
      } catch {
        // Ignore cleanup errors
      }
    }
  });

  describe("1. Main End-to-End Scenario (Steps 1–16 with Separate Real Role Accounts)", () => {
    it("executes the complete 16-step maintenance request lifecycle across Student/Staff, Admin, and Technician A", async () => {
      const studentEmail = `student.a.p10.${runId}@example.com`;
      const studentDisplayName = "P10 Confidential Student Reporter";
      createdEmails.push(studentEmail);

      // Step 1: Student/staff registers publicly
      const regRes = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: studentEmail,
          password: TEST_PASSWORD,
          displayName: studentDisplayName
        });

      expect(regRes.status).toBe(201);
      expect(regRes.body.data.profile.role).toBe(UserRole.STUDENT_STAFF);
      expect(regRes.body.data.profile.accountStatus).toBe(AccountStatus.ACTIVE);
      createdAuthUserIds.push(regRes.body.data.profile.authUserId as string);

      // Step 2: Student/staff logs in
      const studentLoginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: studentEmail,
          password: TEST_PASSWORD
        });

      expect(studentLoginRes.status).toBe(200);
      expect(studentLoginRes.body.data.profile.role).toBe(
        UserRole.STUDENT_STAFF
      );
      const studentToken = studentLoginRes.body.data.session
        .accessToken as string;

      studentA = {
        id: studentLoginRes.body.data.profile.id as string,
        authUserId: studentLoginRes.body.data.profile.authUserId as string,
        email: studentEmail,
        displayName: studentDisplayName,
        role: UserRole.STUDENT_STAFF,
        password: TEST_PASSWORD,
        accessToken: studentToken
      };

      // Step 3: Student/staff submits a maintenance request
      const createReqRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.accessToken}`)
        .send({
          title: "Flickering fluorescent panel in Lecture Room 204",
          description:
            "The front fluorescent lighting fixture flickers and hums loudly during lectures.",
          categoryId,
          campusId,
          blockId,
          floorId,
          roomId,
          additionalLocationDetails: "Above whiteboard row 1"
        });

      expect(createReqRes.status).toBe(201);
      const mainRequestId = createReqRes.body.data.request.id as string;
      createdRequestIds.push(mainRequestId);
      expect(createReqRes.body.data.request.status).toBe(
        RequestStatus.SUBMITTED
      );
      expect(createReqRes.body.data.request.requesterId).toBe(studentA.id);

      // Step 4: Admin logs in
      const adminLoginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: adminAccount.email,
          password: adminAccount.password
        });
      expect(adminLoginRes.status).toBe(200);
      expect(adminLoginRes.body.data.profile.role).toBe(UserRole.ADMIN);
      adminAccount.accessToken = adminLoginRes.body.data.session
        .accessToken as string;

      // Step 5: Admin reviews the request (SUBMITTED -> UNDER_REVIEW)
      const reviewRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/review`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ note: "Reviewed lighting report with building supervisor" });

      expect(reviewRes.status).toBe(200);
      expect(reviewRes.body.data.request.status).toBe(
        RequestStatus.UNDER_REVIEW
      );
      expect(reviewRes.body.data.request.requester).toMatchObject({
        id: studentA.id,
        email: studentA.email,
        displayName: studentA.displayName,
        role: UserRole.STUDENT_STAFF
      });

      // Step 6: Admin approves the request and sets priority (UNDER_REVIEW -> APPROVED)
      const approveRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/approve`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          priority: RequestPriority.HIGH,
          note: "Approved for electrical maintenance dispatch"
        });

      expect(approveRes.status).toBe(200);
      expect(approveRes.body.data.request.status).toBe(RequestStatus.APPROVED);
      expect(approveRes.body.data.request.priority).toBe(RequestPriority.HIGH);

      // Step 7: Admin assigns Technician A (APPROVED -> ASSIGNED)
      const assignRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/assign`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          technicianId: technicianA.id,
          note: "Assigned to Technician Alpha for ballast replacement"
        });

      expect(assignRes.status).toBe(200);
      expect(assignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(assignRes.body.data.request.assignedTechnicianId).toBe(
        technicianA.id
      );

      // Step 8: Technician A logs in
      const techALoginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: technicianA.email,
          password: technicianA.password
        });
      expect(techALoginRes.status).toBe(200);
      expect(techALoginRes.body.data.profile.role).toBe(UserRole.TECHNICIAN);
      technicianA.accessToken = techALoginRes.body.data.session
        .accessToken as string;

      // Step 9: Technician A views the assigned request (list + detail) & verifies reporter privacy
      const techListRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${technicianA.accessToken}`);
      expect(techListRes.status).toBe(200);
      expect(
        (techListRes.body.data.requests as Array<{ id: string }>).some(
          (r) => r.id === mainRequestId
        )
      ).toBe(true);

      const techDetailRes = await request(app)
        .get(`/api/v1/requests/${mainRequestId}`)
        .set("Authorization", `Bearer ${technicianA.accessToken}`);
      expect(techDetailRes.status).toBe(200);
      expect(techDetailRes.body.data.request.id).toBe(mainRequestId);
      expect(techDetailRes.body.data.request.status).toBe(
        RequestStatus.ASSIGNED
      );

      const serializedTechView = JSON.stringify({
        list: techListRes.body,
        detail: techDetailRes.body
      });
      expect(serializedTechView).not.toContain(studentA.id);
      expect(serializedTechView).not.toContain(studentA.email);
      expect(serializedTechView).not.toContain(studentA.displayName);
      expect(serializedTechView).not.toContain("requester");

      // Step 10: Technician A starts work (ASSIGNED -> IN_PROGRESS)
      const startRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/start`)
        .set("Authorization", `Bearer ${technicianA.accessToken}`)
        .send({ note: "Isolated circuit breaker and inspecting fixture" });

      expect(startRes.status).toBe(200);
      expect(startRes.body.data.request.status).toBe(RequestStatus.IN_PROGRESS);

      // Step 11 & Step 12: Technician A adds resolution notes and marks the request Resolved (IN_PROGRESS -> RESOLVED)
      const resolutionNotes =
        "Replaced faulty electronic ballast and installed two new T8 LED tubes. Tested for 15 minutes with zero flicker.";
      const resolveRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/resolve`)
        .set("Authorization", `Bearer ${technicianA.accessToken}`)
        .send({
          resolutionNotes,
          note: "Fixture repaired and tested"
        });

      expect(resolveRes.status).toBe(200);
      expect(resolveRes.body.data.request.status).toBe(RequestStatus.RESOLVED);
      expect(resolveRes.body.data.request.resolutionNotes).toBe(
        resolutionNotes
      );
      expect(resolveRes.body.data.request.resolvedAt).toBeTruthy();
      expect(resolveRes.body.data.request.closedAt).toBeNull();

      // Step 13: Admin logs in again
      const adminReloginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({
          email: adminAccount.email,
          password: adminAccount.password
        });
      expect(adminReloginRes.status).toBe(200);
      adminAccount.accessToken = adminReloginRes.body.data.session
        .accessToken as string;

      // Step 14: Admin verifies the resolution
      const adminVerifyRes = await request(app)
        .get(`/api/v1/requests/${mainRequestId}`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`);
      expect(adminVerifyRes.status).toBe(200);
      expect(adminVerifyRes.body.data.request.status).toBe(
        RequestStatus.RESOLVED
      );
      expect(adminVerifyRes.body.data.request.resolutionNotes).toBe(
        resolutionNotes
      );

      // Step 15: Admin closes the request (RESOLVED -> CLOSED)
      const closeRes = await request(app)
        .post(`/api/v1/requests/${mainRequestId}/close`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          note: "Verified lighting repair in Room 204; closing request."
        });

      expect(closeRes.status).toBe(200);
      expect(closeRes.body.data.request.status).toBe(RequestStatus.CLOSED);
      expect(closeRes.body.data.request.closedAt).toBeTruthy();

      // Step 16: Student/staff checks the final status and complete status history
      const studentFinalRes = await request(app)
        .get(`/api/v1/requests/${mainRequestId}`)
        .set("Authorization", `Bearer ${studentA.accessToken}`);

      expect(studentFinalRes.status).toBe(200);
      expect(studentFinalRes.body.data.request.status).toBe(
        RequestStatus.CLOSED
      );
      expect(studentFinalRes.body.data.request.resolutionNotes).toBe(
        resolutionNotes
      );
      expect(studentFinalRes.body.data.request.resolvedAt).toBeTruthy();
      expect(studentFinalRes.body.data.request.closedAt).toBeTruthy();

      const transitions = (
        studentFinalRes.body.data.request.statusHistories as Array<{
          previousStatus: string | null;
          newStatus: string;
        }>
      ).map((h) => `${h.previousStatus ?? "NONE"}->${h.newStatus}`);

      expect(transitions).toEqual([
        "NONE->SUBMITTED",
        "SUBMITTED->UNDER_REVIEW",
        "UNDER_REVIEW->APPROVED",
        "APPROVED->ASSIGNED",
        "ASSIGNED->IN_PROGRESS",
        "IN_PROGRESS->RESOLVED",
        "RESOLVED->CLOSED"
      ]);
    });
  });

  describe("2. Additional End-to-End Scenarios (Rejection, Cancellation, Reassignment & Invalid Transitions)", () => {
    it("verifies request rejection, pre-work cancellation, technician reassignment, and invalid status transition rejection", async () => {
      // Scenario A: Request Rejection
      const rejectReqCreate = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.accessToken}`)
        .send({
          title: "Install personal coffee machine in corridor",
          description: "Requesting a dedicated outlet for a personal espresso maker.",
          categoryId,
          campusId,
          additionalLocationDetails: "2nd floor west corridor"
        });
      expect(rejectReqCreate.status).toBe(201);
      const rejectRequestId = rejectReqCreate.body.data.request.id as string;
      createdRequestIds.push(rejectRequestId);

      const reviewForReject = await request(app)
        .post(`/api/v1/requests/${rejectRequestId}/review`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ note: "Evaluating corridor fire safety compliance" });
      expect(reviewForReject.status).toBe(200);

      const rejectRes = await request(app)
        .post(`/api/v1/requests/${rejectRequestId}/reject`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          reason: "Personal appliances are not permitted in shared corridors."
        });
      expect(rejectRes.status).toBe(200);
      expect(rejectRes.body.data.request.status).toBe(RequestStatus.REJECTED);

      // Scenario B: Request Cancellation before work begins
      const cancelReqCreate = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.accessToken}`)
        .send({
          title: "Projector HDMI cable loose",
          description: "Display intermittently disconnects.",
          categoryId,
          campusId,
          blockId,
          floorId,
          roomId
        });
      expect(cancelReqCreate.status).toBe(201);
      const cancelRequestId = cancelReqCreate.body.data.request.id as string;
      createdRequestIds.push(cancelRequestId);

      const cancelRes = await request(app)
        .post(`/api/v1/requests/${cancelRequestId}/cancel`)
        .set("Authorization", `Bearer ${studentA.accessToken}`)
        .send({ note: "Re-seated the cable; issue resolved itself." });
      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.request.status).toBe(RequestStatus.CANCELLED);

      // Scenario C: Technician Reassignment (Technician A -> Technician B) & Single Active Assignment
      const reassignReqCreate = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.accessToken}`)
        .send({
          title: "Circuit breaker tripping in Room 204",
          description: "Breaker trips when workbench equipment powers on.",
          categoryId,
          campusId,
          blockId,
          floorId,
          roomId
        });
      expect(reassignReqCreate.status).toBe(201);
      const reassignRequestId = reassignReqCreate.body.data.request.id as string;
      createdRequestIds.push(reassignRequestId);

      await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/review`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({});
      await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/approve`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ priority: RequestPriority.URGENT });
      await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/assign`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          technicianId: technicianA.id,
          note: "Initial assignment to Technician Alpha"
        });

      // Reassign to Technician B
      const reassignRes = await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/reassign`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({
          technicianId: technicianB.id,
          note: "Reassigned to Technician Bravo for high-load panel diagnostics"
        });
      expect(reassignRes.status).toBe(200);
      expect(reassignRes.body.data.request.status).toBe(RequestStatus.ASSIGNED);
      expect(reassignRes.body.data.request.assignedTechnicianId).toBe(
        technicianB.id
      );

      // Technician A can no longer view or start the reassigned request
      const techADenied = await request(app)
        .get(`/api/v1/requests/${reassignRequestId}`)
        .set("Authorization", `Bearer ${technicianA.accessToken}`);
      expect(techADenied.status).toBe(403);

      // Technician B can view and start work, and assignment history has both records
      const techBView = await request(app)
        .get(`/api/v1/requests/${reassignRequestId}`)
        .set("Authorization", `Bearer ${technicianB.accessToken}`);
      expect(techBView.status).toBe(200);

      const assignHistoryRes = await request(app)
        .get(`/api/v1/requests/${reassignRequestId}/assignment-history`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`);
      expect(assignHistoryRes.status).toBe(200);
      expect(assignHistoryRes.body.data.assignmentHistory).toHaveLength(2);
      expect(assignHistoryRes.body.data.assignmentHistory[0]).toMatchObject({
        previousTechnicianId: null,
        newTechnicianId: technicianA.id
      });
      expect(assignHistoryRes.body.data.assignmentHistory[1]).toMatchObject({
        previousTechnicianId: technicianA.id,
        newTechnicianId: technicianB.id
      });

      // Scenario D: Invalid Status Transitions
      // Cannot resolve before starting work (currently ASSIGNED)
      const invalidResolve = await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/resolve`)
        .set("Authorization", `Bearer ${technicianB.accessToken}`)
        .send({ resolutionNotes: "Trying to resolve before starting work" });
      expect(invalidResolve.status).toBe(400);
      expect(invalidResolve.body.error.code).toBe("INVALID_STATUS_TRANSITION");

      // Cannot close before RESOLVED
      const invalidClose = await request(app)
        .post(`/api/v1/requests/${reassignRequestId}/close`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ note: "Trying to close before resolution" });
      expect(invalidClose.status).toBe(400);
      expect(invalidClose.body.error.code).toBe("INVALID_STATUS_TRANSITION");
    });
  });

  describe("3. Security, Privacy, Access Control & Account Suspension Verification", () => {
    it("enforces cross-user isolation, unassigned technician isolation, invalid token rejection, role restrictions, and reporter privacy", async () => {
      // Register & log in a second student (studentB)
      const studentBEmail = `student.b.p10.${runId}@example.com`;
      createdEmails.push(studentBEmail);

      const regBRes = await request(app)
        .post("/api/v1/auth/register")
        .send({
          email: studentBEmail,
          password: TEST_PASSWORD,
          displayName: "P10 Second Student"
        });
      expect(regBRes.status).toBe(201);
      createdAuthUserIds.push(regBRes.body.data.profile.authUserId as string);

      const loginBRes = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: studentBEmail, password: TEST_PASSWORD });
      expect(loginBRes.status).toBe(200);

      studentB = {
        id: loginBRes.body.data.profile.id as string,
        authUserId: loginBRes.body.data.profile.authUserId as string,
        email: studentBEmail,
        displayName: "P10 Second Student",
        role: UserRole.STUDENT_STAFF,
        password: TEST_PASSWORD,
        accessToken: loginBRes.body.data.session.accessToken as string
      };

      const targetRequestId = createdRequestIds[0]!;

      // 1. Cross-user request access: Student B cannot view or cancel Student A's request
      const crossViewRes = await request(app)
        .get(`/api/v1/requests/${targetRequestId}`)
        .set("Authorization", `Bearer ${studentB.accessToken}`);
      expect(crossViewRes.status).toBe(403);
      expect(crossViewRes.body.error.code).toBe("FORBIDDEN");

      const crossCancelRes = await request(app)
        .post(`/api/v1/requests/${targetRequestId}/cancel`)
        .set("Authorization", `Bearer ${studentB.accessToken}`)
        .send({});
      expect(crossCancelRes.status).toBe(403);

      const studentBListRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${studentB.accessToken}`);
      expect(studentBListRes.status).toBe(200);
      expect(studentBListRes.body.data.requests).toHaveLength(0);

      // 2. Technician access to unassigned request: Technician B cannot view targetRequestId (assigned to Technician A)
      const unassignedTechRes = await request(app)
        .get(`/api/v1/requests/${targetRequestId}`)
        .set("Authorization", `Bearer ${technicianB.accessToken}`);
      expect(unassignedTechRes.status).toBe(403);
      expect(unassignedTechRes.body.error.code).toBe("FORBIDDEN");

      // 3. Technician response privacy inspection across detail, status-history, assignment-history, and search
      const [techDetail, techStatusHist, techAssignHist, techSearchByReporter] =
        await Promise.all([
          request(app)
            .get(`/api/v1/requests/${targetRequestId}`)
            .set("Authorization", `Bearer ${technicianA.accessToken}`),
          request(app)
            .get(`/api/v1/requests/${targetRequestId}/status-history`)
            .set("Authorization", `Bearer ${technicianA.accessToken}`),
          request(app)
            .get(`/api/v1/requests/${targetRequestId}/assignment-history`)
            .set("Authorization", `Bearer ${technicianA.accessToken}`),
          request(app)
            .get("/api/v1/requests")
            .query({ search: studentA.displayName })
            .set("Authorization", `Bearer ${technicianA.accessToken}`)
        ]);

      expect(techDetail.status).toBe(200);
      expect(techStatusHist.status).toBe(200);
      expect(techAssignHist.status).toBe(200);
      expect(techSearchByReporter.status).toBe(200);
      expect(techSearchByReporter.body.data.requests).toHaveLength(0);

      const combinedTechPayload = JSON.stringify({
        detail: techDetail.body,
        statusHistory: techStatusHist.body,
        assignmentHistory: techAssignHist.body
      });
      expect(combinedTechPayload).not.toContain(studentA.id);
      expect(combinedTechPayload).not.toContain(studentA.email);
      expect(combinedTechPayload).not.toContain(studentA.displayName);
      expect(combinedTechPayload).not.toContain("requesterId");
      expect(combinedTechPayload).not.toContain("requester");
      expect(combinedTechPayload).not.toContain("actorUserId");

      // 4. Invalid token & unauthenticated access
      const noTokenRes = await request(app).get("/api/v1/requests");
      expect(noTokenRes.status).toBe(401);
      expect(noTokenRes.body.error.code).toBe("UNAUTHORIZED");

      const badTokenRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", "Bearer invalid.forged.jwt");
      expect(badTokenRes.status).toBe(401);
      expect(badTokenRes.body.error.code).toBe("UNAUTHORIZED");

      // 5. Public registration cannot create privileged roles
      for (const forbiddenRole of ["ADMIN", "TECHNICIAN"]) {
        const privRegRes = await request(app)
          .post("/api/v1/auth/register")
          .send({
            email: `forbidden.${forbiddenRole.toLowerCase()}.${runId}@example.com`,
            password: TEST_PASSWORD,
            role: forbiddenRole
          });
        expect(privRegRes.status).toBe(403);
        expect(privRegRes.body.error.code).toBe("FORBIDDEN_ROLE_SELECTION");
      }

      // 6. Unauthorized API access by non-admins
      const studentUsersAccess = await request(app)
        .get("/api/v1/users")
        .set("Authorization", `Bearer ${studentA.accessToken}`);
      expect(studentUsersAccess.status).toBe(403);

      const techAuditAccess = await request(app)
        .get("/api/v1/admin/audit-logs")
        .set("Authorization", `Bearer ${technicianA.accessToken}`);
      expect(techAuditAccess.status).toBe(403);

      // 7. Suspended account blocks login and API access while preserving historical records
      const suspendRes = await request(app)
        .patch(`/api/v1/users/${studentB.id}/status`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ accountStatus: AccountStatus.SUSPENDED });
      expect(suspendRes.status).toBe(200);
      expect(suspendRes.body.data.user.accountStatus).toBe(
        AccountStatus.SUSPENDED
      );

      const suspendedApiRes = await request(app)
        .get("/api/v1/auth/me")
        .set("Authorization", `Bearer ${studentB.accessToken}`);
      expect(suspendedApiRes.status).toBe(403);
      expect(suspendedApiRes.body.error.code).toBe("ACCOUNT_SUSPENDED");

      const suspendedLoginRes = await request(app)
        .post("/api/v1/auth/login")
        .send({ email: studentB.email, password: studentB.password });
      expect(suspendedLoginRes.status).toBe(403);
      expect(suspendedLoginRes.body.error.code).toBe("ACCOUNT_SUSPENDED");

      // Reactivate account
      const activateRes = await request(app)
        .patch(`/api/v1/users/${studentB.id}/status`)
        .set("Authorization", `Bearer ${adminAccount.accessToken}`)
        .send({ accountStatus: AccountStatus.ACTIVE });
      expect(activateRes.status).toBe(200);
      expect(activateRes.body.data.user.accountStatus).toBe(
        AccountStatus.ACTIVE
      );
    });
  });
});
