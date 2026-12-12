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
import {
  setAttachmentStorage,
  resetAttachmentStorage
} from "../src/modules/maintenance-requests/maintenance-request.attachments.js";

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

describe("CampuFix - P07 Maintenance Requests (Creation, Retrieval, Filtering & Cancellation)", () => {
  let adminActor: TestActor;
  let studentA: TestActor;
  let studentB: TestActor;
  let tech1: TestActor;
  let tech2: TestActor;

  let campusAId: string;
  let campusBId: string;
  let inactiveCampusId: string;
  let blockA1Id: string;
  let blockB1Id: string;
  let floorA1Id: string;
  let floorB1Id: string;
  let roomA101Id: string;
  let roomB201Id: string;
  let categoryElectricalId: string;
  let categoryPlumbingId: string;
  let inactiveCategoryId: string;

  const createdEmails: string[] = [];
  const createdCampusIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdRequestIds: string[] = [];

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

  function installMockTokenVerifier(): void {
    const actors = [adminActor, studentA, studentB, tech1, tech2].filter(Boolean);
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
    adminActor = await createActor("p07admin", UserRole.ADMIN, "P07 Admin");
    studentA = await createActor(
      "p07studenta",
      UserRole.STUDENT,
      "P07SecretStudentAlice"
    );
    studentB = await createActor(
      "p07studentb",
      UserRole.STUDENT,
      "P07SecretStudentBob"
    );
    tech1 = await createActor("p07tech1", UserRole.TECHNICIAN, "P07 Tech One");
    tech2 = await createActor("p07tech2", UserRole.TECHNICIAN, "P07 Tech Two");

    const campusA = await prisma.campus.create({
      data: {
        name: `P07 Engineering Campus ${runId}`,
        code: `P07-ENG-${runId}`,
        isActive: true
      }
    });
    campusAId = campusA.id;
    createdCampusIds.push(campusAId);

    const campusB = await prisma.campus.create({
      data: {
        name: `P07 Main Campus ${runId}`,
        code: `P07-MAIN-${runId}`,
        isActive: true
      }
    });
    campusBId = campusB.id;
    createdCampusIds.push(campusBId);

    const inactiveCampus = await prisma.campus.create({
      data: {
        name: `P07 Inactive Campus ${runId}`,
        code: `P07-INACT-${runId}`,
        isActive: false
      }
    });
    inactiveCampusId = inactiveCampus.id;
    createdCampusIds.push(inactiveCampusId);

    const blockA1 = await prisma.block.create({
      data: {
        campusId: campusAId,
        name: "Block A1",
        isActive: true
      }
    });
    blockA1Id = blockA1.id;

    const blockB1 = await prisma.block.create({
      data: {
        campusId: campusBId,
        name: "Block B1",
        isActive: true
      }
    });
    blockB1Id = blockB1.id;

    const floorA1 = await prisma.floor.create({
      data: {
        blockId: blockA1Id,
        name: "Floor 1",
        isActive: true
      }
    });
    floorA1Id = floorA1.id;

    const floorB1 = await prisma.floor.create({
      data: {
        blockId: blockB1Id,
        name: "Floor 2",
        isActive: true
      }
    });
    floorB1Id = floorB1.id;

    const roomA101 = await prisma.room.create({
      data: {
        floorId: floorA1Id,
        name: "Room 101",
        isActive: true
      }
    });
    roomA101Id = roomA101.id;

    const roomB201 = await prisma.room.create({
      data: {
        floorId: floorB1Id,
        name: "Room 201",
        isActive: true
      }
    });
    roomB201Id = roomB201.id;

    const catElectrical = await prisma.maintenanceCategory.create({
      data: {
        name: `P07 Electrical ${runId}`,
        description: "Electrical issues",
        isActive: true
      }
    });
    categoryElectricalId = catElectrical.id;
    createdCategoryIds.push(categoryElectricalId);

    const catPlumbing = await prisma.maintenanceCategory.create({
      data: {
        name: `P07 Plumbing ${runId}`,
        description: "Water and drainage issues",
        isActive: true
      }
    });
    categoryPlumbingId = catPlumbing.id;
    createdCategoryIds.push(categoryPlumbingId);

    const catInactive = await prisma.maintenanceCategory.create({
      data: {
        name: `P07 Inactive Category ${runId}`,
        description: "Archived category",
        isActive: false
      }
    });
    inactiveCategoryId = catInactive.id;
    createdCategoryIds.push(inactiveCategoryId);
  });

  afterEach(() => {
    resetTokenVerifier();
    resetAllRateLimiters();
    resetAttachmentStorage();
  });

  afterAll(async () => {
    resetTokenVerifier();
    resetAllRateLimiters();

    const actorIds = [
      adminActor?.id,
      studentA?.id,
      studentB?.id,
      tech1?.id,
      tech2?.id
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

    if (createdCampusIds.length > 0) {
      await prisma.campus.deleteMany({
        where: { id: { in: createdCampusIds } }
      });
    }

    if (createdCategoryIds.length > 0) {
      await prisma.maintenanceCategory.deleteMany({
        where: { id: { in: createdCategoryIds } }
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

  describe("1. Maintenance Request Creation & Initial Status History", () => {
    it("allows STUDENT to submit a valid request and records initial SUBMITTED status history", async () => {
      installMockTokenVerifier();

      const res = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Broken classroom ceiling light (${runId})`,
          description:
            "Two fluorescent tubes above the front whiteboard are flickering and buzzing.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: roomA101Id,
          additionalLocationDetails: "Near the instructor lectern"
        });

      expect(res.status).toBe(201);
      const created = res.body.data.request;
      createdRequestIds.push(created.id);

      expect(created).toMatchObject({
        title: `Broken classroom ceiling light (${runId})`,
        description:
          "Two fluorescent tubes above the front whiteboard are flickering and buzzing.",
        categoryId: categoryElectricalId,
        campusId: campusAId,
        blockId: blockA1Id,
        floorId: floorA1Id,
        roomId: roomA101Id,
        additionalLocationDetails: "Near the instructor lectern",
        requesterId: studentA.id,
        assignedTechnicianId: null,
        assignedTechnician: null,
        status: RequestStatus.SUBMITTED,
        priority: RequestPriority.MEDIUM,
        resolutionNotes: null,
        resolvedAt: null,
        closedAt: null
      });

      // Verify initial SUBMITTED status history record is included in response and persisted in DB
      expect(Array.isArray(created.statusHistories)).toBe(true);
      expect(created.statusHistories).toHaveLength(1);
      expect(created.statusHistories[0]).toMatchObject({
        requestId: created.id,
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED
      });

      const dbHistory = await prisma.requestStatusHistory.findMany({
        where: { requestId: created.id }
      });
      expect(dbHistory).toHaveLength(1);
      expect(dbHistory[0]?.actorUserId).toBe(studentA.id);
      expect(dbHistory[0]?.previousStatus).toBeNull();
      expect(dbHistory[0]?.newStatus).toBe(RequestStatus.SUBMITTED);

      // Verify audit log was created
      const audit = await prisma.auditLog.findFirst({
        where: {
          actorUserId: studentA.id,
          action: "REQUEST_CREATED",
          targetId: created.id
        }
      });
      expect(audit).not.toBeNull();
    });

    it("requires building (blockId) and supports optional floor/room levels", async () => {
      installMockTokenVerifier();

      // Missing/null blockId must be rejected with 400 VALIDATION_ERROR
      const missingBlockRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Damaged walkway bollard light (${runId})`,
          description: "Bollard light near main gate is knocked over and needs repair.",
          categoryId: categoryElectricalId,
          campusId: campusBId,
          blockId: null,
          floorId: null,
          roomId: null,
          additionalLocationDetails: "Main gate pedestrian entrance"
        });

      expect(missingBlockRes.status).toBe(400);
      expect(missingBlockRes.body.error.code).toBe("VALIDATION_ERROR");
      expect(missingBlockRes.body.error.fields?.blockId).toBeDefined();

      // Campus + Block + Floor common area (corridor/toilet) without room
      const corridorRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentB.token}`)
        .send({
          title: `Leaking restroom sink pipe (${runId})`,
          description: "Water pooling under the sink in the Floor 1 restroom.",
          categoryId: categoryPlumbingId,
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: null,
          additionalLocationDetails: "Floor 1 west corridor restroom"
        });

      expect(corridorRes.status).toBe(201);
      createdRequestIds.push(corridorRes.body.data.request.id);
      expect(corridorRes.body.data.request).toMatchObject({
        campusId: campusAId,
        blockId: blockA1Id,
        floorId: floorA1Id,
        roomId: null,
        room: null,
        requesterId: studentB.id,
        status: RequestStatus.SUBMITTED
      });
    });

    it("strictly derives requester identity from the authenticated user and ignores spoofed body fields", async () => {
      installMockTokenVerifier();

      const res = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Spoofed requester test (${runId})`,
          description: "Attempting to spoof requesterId, status, and priority in body.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id,
          requesterId: studentB.id,
          requester: {
            id: studentB.id,
            email: studentB.email,
            displayName: studentB.displayName
          },
          status: RequestStatus.APPROVED,
          priority: RequestPriority.URGENT,
          assignedTechnicianId: tech1.id
        });

      expect(res.status).toBe(201);
      const created = res.body.data.request;
      createdRequestIds.push(created.id);

      // Must belong to studentA, NOT studentB, and start as SUBMITTED with null priority/technician
      expect(created.requesterId).toBe(studentA.id);
      expect(created.requesterId).not.toBe(studentB.id);
      expect(created.status).toBe(RequestStatus.SUBMITTED);
      expect(created.priority).toBe(RequestPriority.MEDIUM);
      expect(created.assignedTechnicianId).toBeNull();
    });

    it("rejects unauthenticated callers with 401 and rejects ADMIN/TECHNICIAN creation attempts with 403", async () => {
      const unauthRes = await request(app).post("/api/v1/requests").send({
        title: "Unauthenticated request",
        description: "Should fail with 401",
        categoryId: categoryElectricalId,
        campusId: campusAId
      });
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.body.error.code).toBe("UNAUTHORIZED");

      installMockTokenVerifier();

      for (const nonStudent of [adminActor, tech1]) {
        const res = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${nonStudent.token}`)
          .send({
            title: "Disallowed role request creation",
            description: "Only STUDENT may submit maintenance requests.",
            categoryId: categoryElectricalId,
            campusId: campusAId
          });
        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }
    });
  });

  describe("2. Input Validation: Title, Description, Category & Location Hierarchy", () => {
    it("rejects missing or whitespace-only title or description with 400 VALIDATION_ERROR", async () => {
      installMockTokenVerifier();

      const invalidPayloads = [
        {
          // Missing title
          description: "Valid description",
          categoryId: categoryElectricalId,
          campusId: campusAId
        },
        {
          // Empty title
          title: "   ",
          description: "Valid description",
          categoryId: categoryElectricalId,
          campusId: campusAId
        },
        {
          // Missing description
          title: "Valid title",
          categoryId: categoryElectricalId,
          campusId: campusAId
        },
        {
          // Empty description
          title: "Valid title",
          description: "   ",
          categoryId: categoryElectricalId,
          campusId: campusAId
        }
      ];

      for (const payload of invalidPayloads) {
        const res = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send(payload);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("VALIDATION_ERROR");
      }
    });

    it("rejects non-UUID, non-existent, or inactive category with 400", async () => {
      installMockTokenVerifier();

      // Non-UUID categoryId
      const badUuidRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: "Invalid category UUID",
          description: "Testing bad category UUID",
          categoryId: "not-a-uuid",
          campusId: campusAId
        });
      expect(badUuidRes.status).toBe(400);
      expect(badUuidRes.body.error.code).toBe("VALIDATION_ERROR");

      // Non-existent category UUID
      const missingCatRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: "Non-existent category",
          description: "Testing missing category ID",
          categoryId: "00000000-0000-4000-8000-000000000099",
          campusId: campusAId,
          blockId: blockA1Id
        });
      expect(missingCatRes.status).toBe(400);
      expect(missingCatRes.body.error.code).toBe("INVALID_CATEGORY");

      // Inactive category
      const inactiveCatRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: "Inactive category",
          description: "Testing inactive category ID",
          categoryId: inactiveCategoryId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      expect(inactiveCatRes.status).toBe(400);
      expect(inactiveCatRes.body.error.code).toBe("INVALID_CATEGORY");
    });

    it("rejects invalid campus or mismatched/skipped location hierarchy combinations with 400 INVALID_LOCATION_HIERARCHY", async () => {
      installMockTokenVerifier();

      const invalidLocations = [
        // Non-existent campus
        {
          campusId: "00000000-0000-4000-8000-000000000088",
          blockId: blockA1Id
        },
        // Inactive campus
        {
          campusId: inactiveCampusId,
          blockId: blockA1Id
        },
        // Block belongs to Campus B, but Campus A is selected
        {
          campusId: campusAId,
          blockId: blockB1Id
        },
        // Floor belongs to Block B1, but Block A1 is selected
        {
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorB1Id
        },
        // Room belongs to Floor B1, but Floor A1 is selected
        {
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: roomB201Id
        },
        // Skipped floor (roomId provided without floorId)
        {
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: null,
          roomId: roomA101Id
        }
      ];

      for (const loc of invalidLocations) {
        const res = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: "Invalid location combination",
            description: "Should fail location hierarchy validation",
            categoryId: categoryElectricalId,
            ...loc
          });
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe("INVALID_LOCATION_HIERARCHY");
      }
    });
  });

  describe("3. Ownership, Role-Based Listing, Detail Retrieval, Filtering & Pagination", () => {
    let reqA1Id: string;
    let reqA2AssignedTech1Id: string;
    let reqB1AssignedTech2Id: string;

    beforeAll(async () => {
      installMockTokenVerifier();

      // Create Request A1 via API (Student A, Campus A, Electrical, SUBMITTED)
      const resA1 = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Filterable Socket Sparking (${runId})`,
          description: "Wall socket sparks when plugging in laptop charger.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: roomA101Id
        });
      reqA1Id = resA1.body.data.request.id;
      createdRequestIds.push(reqA1Id);

      // Create Request A2 via API (Student A, Campus B, Plumbing), then set ASSIGNED to tech1 + HIGH priority for filtering tests
      const resA2 = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Filterable Pipe Burst (${runId})`,
          description: "Main water pipe burst near Campus B courtyard.",
          categoryId: categoryPlumbingId,
          campusId: campusBId,
          blockId: blockB1Id
        });
      reqA2AssignedTech1Id = resA2.body.data.request.id;
      createdRequestIds.push(reqA2AssignedTech1Id);

      await prisma.maintenanceRequest.update({
        where: { id: reqA2AssignedTech1Id },
        data: {
          status: RequestStatus.ASSIGNED,
          priority: RequestPriority.HIGH,
          assignedTechnicianId: tech1.id
        }
      });

      // Create Request B1 via API (Student B, Campus B, Electrical), assigned to tech2
      const resB1 = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentB.token}`)
        .send({
          title: `Student B Corridor Light (${runId})`,
          description: "Corridor light out on Floor 2.",
          categoryId: categoryElectricalId,
          campusId: campusBId,
          blockId: blockB1Id,
          floorId: floorB1Id
        });
      reqB1AssignedTech2Id = resB1.body.data.request.id;
      createdRequestIds.push(reqB1AssignedTech2Id);

      await prisma.maintenanceRequest.update({
        where: { id: reqB1AssignedTech2Id },
        data: {
          status: RequestStatus.ASSIGNED,
          priority: RequestPriority.LOW,
          assignedTechnicianId: tech2.id
        }
      });
    });

    it("enforces ownership: STUDENT only sees own requests in list and gets 403 FORBIDDEN on another user's request", async () => {
      installMockTokenVerifier();

      const listARes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`);

      expect(listARes.status).toBe(200);
      const listAIds = listARes.body.data.requests.map(
        (r: { id: string }) => r.id
      );
      expect(listAIds).toContain(reqA1Id);
      expect(listAIds).toContain(reqA2AssignedTech1Id);
      expect(listAIds).not.toContain(reqB1AssignedTech2Id);
      for (const reqItem of listARes.body.data.requests) {
        expect(reqItem.requesterId).toBe(studentA.id);
      }

      // Student A cannot view Student B's request detail
      const crossDetailRes = await request(app)
        .get(`/api/v1/requests/${reqB1AssignedTech2Id}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(crossDetailRes.status).toBe(403);
      expect(crossDetailRes.body.error.code).toBe("FORBIDDEN");

      // Student A can view own request detail
      const ownDetailRes = await request(app)
        .get(`/api/v1/requests/${reqA1Id}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(ownDetailRes.status).toBe(200);
      expect(ownDetailRes.body.data.request.id).toBe(reqA1Id);
    });

    it("allows ADMIN to view all requests with reporter identity", async () => {
      installMockTokenVerifier();

      const adminListRes = await request(app)
        .get("/api/v1/requests")
        .query({ search: runId, limit: 50 })
        .set("Authorization", `Bearer ${adminActor.token}`);

      expect(adminListRes.status).toBe(200);
      const adminIds = adminListRes.body.data.requests.map(
        (r: { id: string }) => r.id
      );
      expect(adminIds).toContain(reqA1Id);
      expect(adminIds).toContain(reqA2AssignedTech1Id);
      expect(adminIds).toContain(reqB1AssignedTech2Id);

      const reqA1InAdmin = adminListRes.body.data.requests.find(
        (r: { id: string }) => r.id === reqA1Id
      );
      expect(reqA1InAdmin.requester).toEqual({
        id: studentA.id,
        email: studentA.email,
        displayName: studentA.displayName,
        role: UserRole.STUDENT
      });
    });

    it("restricts TECHNICIAN to assigned requests only with technician-safe DTOs (no reporter identity)", async () => {
      installMockTokenVerifier();

      // Tech 1 lists requests -> sees only reqA2AssignedTech1Id
      const techListRes = await request(app)
        .get("/api/v1/requests")
        .set("Authorization", `Bearer ${tech1.token}`);

      expect(techListRes.status).toBe(200);
      const techIds = techListRes.body.data.requests.map(
        (r: { id: string }) => r.id
      );
      expect(techIds).toEqual([reqA2AssignedTech1Id]);

      const serializedList = JSON.stringify(techListRes.body);
      expect(serializedList).not.toContain("requesterId");
      expect(serializedList).not.toContain("requester");
      expect(serializedList).not.toContain(studentA.id);
      expect(serializedList).not.toContain(studentA.email);
      expect(serializedList).not.toContain(studentA.displayName);

      // Tech 1 cannot view unassigned reqA1Id or Tech 2's reqB1AssignedTech2Id
      const unassignedRes = await request(app)
        .get(`/api/v1/requests/${reqA1Id}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(unassignedRes.status).toBe(403);
      expect(unassignedRes.body.error.code).toBe("FORBIDDEN");

      const otherTechRes = await request(app)
        .get(`/api/v1/requests/${reqB1AssignedTech2Id}`)
        .set("Authorization", `Bearer ${tech1.token}`);
      expect(otherTechRes.status).toBe(403);
      expect(otherTechRes.body.error.code).toBe("FORBIDDEN");
    });

    it("supports filtering (status, priority, campusId, blockId, categoryId, search) and pagination", async () => {
      installMockTokenVerifier();

      // Filter by status=ASSIGNED and priority=HIGH for Student A
      const filteredStudentRes = await request(app)
        .get("/api/v1/requests")
        .query({
          status: RequestStatus.ASSIGNED,
          priority: RequestPriority.HIGH
        })
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(filteredStudentRes.status).toBe(200);
      expect(filteredStudentRes.body.data.requests).toHaveLength(1);
      expect(filteredStudentRes.body.data.requests[0].id).toBe(
        reqA2AssignedTech1Id
      );

      // Filter by campusId and categoryId for Admin
      const filteredAdminRes = await request(app)
        .get("/api/v1/requests")
        .query({
          campusId: campusBId,
          categoryId: categoryPlumbingId
        })
        .set("Authorization", `Bearer ${adminActor.token}`);
      expect(filteredAdminRes.status).toBe(200);
      expect(filteredAdminRes.body.data.requests).toHaveLength(1);
      expect(filteredAdminRes.body.data.requests[0].id).toBe(
        reqA2AssignedTech1Id
      );

      // Filter by search keyword
      const searchRes = await request(app)
        .get("/api/v1/requests")
        .query({ search: `Socket Sparking (${runId})` })
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.requests).toHaveLength(1);
      expect(searchRes.body.data.requests[0].id).toBe(reqA1Id);

      // Pagination check: Student A has at least 4 requests created in this suite
      const page1Res = await request(app)
        .get("/api/v1/requests")
        .query({ page: 1, limit: 2 })
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(page1Res.status).toBe(200);
      expect(page1Res.body.data.requests).toHaveLength(2);
      expect(page1Res.body.meta.page).toBe(1);
      expect(page1Res.body.meta.limit).toBe(2);
      expect(page1Res.body.meta.total).toBeGreaterThanOrEqual(4);
      expect(page1Res.body.meta.totalPages).toBeGreaterThanOrEqual(2);

      const page2Res = await request(app)
        .get("/api/v1/requests")
        .query({ page: 2, limit: 2 })
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(page2Res.status).toBe(200);
      expect(page2Res.body.data.requests).toHaveLength(2);
      expect(page2Res.body.meta.page).toBe(2);

      const page1Ids = page1Res.body.data.requests.map(
        (r: { id: string }) => r.id
      );
      const page2Ids = page2Res.body.data.requests.map(
        (r: { id: string }) => r.id
      );
      for (const id of page1Ids) {
        expect(page2Ids).not.toContain(id);
      }
    });
  });

  describe("4. Eligible Request Cancellation & Restrictions", () => {
    it("allows the owner to cancel their own request only in SUBMITTED or UNDER_REVIEW before approval/assignment, preserving record identity and history", async () => {
      installMockTokenVerifier();

      for (const eligibleStatus of [
        RequestStatus.SUBMITTED,
        RequestStatus.UNDER_REVIEW
      ]) {
        const createRes = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: `Cancellable from ${eligibleStatus} (${runId})`,
            description: "Testing cancellation from eligible pre-approval state.",
            categoryId: categoryElectricalId,
            campusId: campusAId,
            blockId: blockA1Id
          });
        expect(createRes.status).toBe(201);
        const created = createRes.body.data.request;
        const reqId = created.id;
        createdRequestIds.push(reqId);

        if (eligibleStatus === RequestStatus.UNDER_REVIEW) {
          const reviewRes = await request(app)
            .post(`/api/v1/requests/${reqId}/review`)
            .set("Authorization", `Bearer ${adminActor.token}`)
            .send({ note: "Moving to review" });
          expect(reviewRes.status).toBe(200);
        }

        const cancelRes = await request(app)
          .post(`/api/v1/requests/${reqId}/cancel`)
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            confirmed: true,
            note: `Cancelled while ${eligibleStatus}`
          });

        expect(cancelRes.status).toBe(200);
        expect(cancelRes.body.data.message).toContain(created.requestNumber);
        expect(cancelRes.body.data.request).toMatchObject({
          id: created.id,
          requestNumber: created.requestNumber,
          requesterId: studentA.id,
          createdAt: created.createdAt,
          status: RequestStatus.CANCELLED
        });

        const histories = cancelRes.body.data.request.statusHistories;
        const lastHistory = histories[histories.length - 1];
        expect(lastHistory).toMatchObject({
          requestId: reqId,
          previousStatus: eligibleStatus,
          newStatus: RequestStatus.CANCELLED,
          note: `Cancelled while ${eligibleStatus}`
        });

        // Repeated cancellation must be rejected safely without duplicate history entries
        const repeatRes = await request(app)
          .post(`/api/v1/requests/${reqId}/cancel`)
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({ confirmed: true, note: "Duplicate attempt" });
        expect(repeatRes.status).toBe(409);
        expect(repeatRes.body.error.code).toBe("REQUEST_ALREADY_CANCELLED");

        const dbHistories = await prisma.requestStatusHistory.findMany({
          where: { requestId: reqId }
        });
        expect(
          dbHistories.filter((h) => h.newStatus === RequestStatus.CANCELLED)
        ).toHaveLength(1);
      }
    });

    it("permanently locks requester cancellation after admin approval or technician assignment, even if status changes or assignment is removed", async () => {
      installMockTokenVerifier();

      // 1. APPROVED and ASSIGNED states are locked with 409 CANCELLATION_LOCKED
      for (const lockedStatus of [
        RequestStatus.APPROVED,
        RequestStatus.ASSIGNED
      ]) {
        const createRes = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: `Locked in ${lockedStatus} (${runId})`,
            description: "Testing cancellation lock after approval or assignment.",
            categoryId: categoryElectricalId,
            campusId: campusAId,
            blockId: blockA1Id
          });
        const reqId = createRes.body.data.request.id;
        createdRequestIds.push(reqId);

        await prisma.maintenanceRequest.update({
          where: { id: reqId },
          data: {
            status: lockedStatus,
            ...(lockedStatus === RequestStatus.ASSIGNED
              ? { assignedTechnicianId: tech1.id }
              : {})
          }
        });

        const cancelRes = await request(app)
          .post(`/api/v1/requests/${reqId}/cancel`)
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({ confirmed: true });

        expect(cancelRes.status).toBe(409);
        expect(cancelRes.body.error.code).toBe("CANCELLATION_LOCKED");

        const unchanged = await prisma.maintenanceRequest.findUnique({
          where: { id: reqId },
          select: { status: true }
        });
        expect(unchanged?.status).toBe(lockedStatus);
      }

      // 2. Durable lock: prior approval history blocks cancel even if status is reverted to UNDER_REVIEW
      const durableApprovalCreate = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Durable approval lock test (${runId})`,
          description: "Testing durable approval history lock against status rollback.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      const approvalReqId = durableApprovalCreate.body.data.request.id;
      createdRequestIds.push(approvalReqId);

      await request(app)
        .post(`/api/v1/requests/${approvalReqId}/review`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({});
      await request(app)
        .post(`/api/v1/requests/${approvalReqId}/approve`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({});
      await prisma.maintenanceRequest.update({
        where: { id: approvalReqId },
        data: { status: RequestStatus.UNDER_REVIEW }
      });

      const cancelAfterApprovalRollback = await request(app)
        .post(`/api/v1/requests/${approvalReqId}/cancel`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({ confirmed: true });
      expect(cancelAfterApprovalRollback.status).toBe(409);
      expect(cancelAfterApprovalRollback.body.error.code).toBe("CANCELLATION_LOCKED");

      // 3. Durable lock: prior assignment history blocks cancel even if technician is unassigned and status reverted
      const durableAssignCreate = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Durable assignment lock test (${runId})`,
          description: "Testing durable assignment history lock after unassignment.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      const assignReqId = durableAssignCreate.body.data.request.id;
      createdRequestIds.push(assignReqId);

      await prisma.assignmentHistory.create({
        data: {
          requestId: assignReqId,
          actorUserId: adminActor.id,
          previousTechnicianId: null,
          newTechnicianId: tech1.id
        }
      });

      const cancelAfterAssignmentRemoved = await request(app)
        .post(`/api/v1/requests/${assignReqId}/cancel`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({ confirmed: true });
      expect(cancelAfterAssignmentRemoved.status).toBe(409);
      expect(cancelAfterAssignmentRemoved.body.error.code).toBe("CANCELLATION_LOCKED");
    });

    it("rejects cancellation in IN_PROGRESS, RESOLVED, CLOSED, and REJECTED with 400 INVALID_STATUS_TRANSITION", async () => {
      installMockTokenVerifier();

      for (const nonEligibleStatus of [
        RequestStatus.IN_PROGRESS,
        RequestStatus.RESOLVED,
        RequestStatus.CLOSED,
        RequestStatus.REJECTED
      ]) {
        const createRes = await request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: `Non-cancellable in ${nonEligibleStatus} (${runId})`,
            description: "Testing cancellation rejection in non-cancellable states.",
            categoryId: categoryElectricalId,
            campusId: campusAId,
            blockId: blockA1Id
          });
        const reqId = createRes.body.data.request.id;
        createdRequestIds.push(reqId);

        await prisma.maintenanceRequest.update({
          where: { id: reqId },
          data: { status: nonEligibleStatus }
        });

        const cancelRes = await request(app)
          .post(`/api/v1/requests/${reqId}/cancel`)
          .set("Authorization", `Bearer ${studentA.token}`)
          .send();

        expect(cancelRes.status).toBe(400);
        expect(cancelRes.body.error.code).toBe("INVALID_STATUS_TRANSITION");

        // Status in database must remain unchanged
        const unchanged = await prisma.maintenanceRequest.findUnique({
          where: { id: reqId },
          select: { status: true }
        });
        expect(unchanged?.status).toBe(nonEligibleStatus);
      }
    });

    it("rejects cancellation by another student/staff user, technician, or admin with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      const createRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Protected ownership cancellation test (${runId})`,
          description: "Only Student A owns this request.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      const reqId = createRes.body.data.request.id;
      createdRequestIds.push(reqId);

      for (const unauthorizedActor of [studentB, tech1, adminActor]) {
        const res = await request(app)
          .post(`/api/v1/requests/${reqId}/cancel`)
          .set("Authorization", `Bearer ${unauthorizedActor.token}`)
          .send();

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");
      }

      const stillSubmitted = await prisma.maintenanceRequest.findUnique({
        where: { id: reqId },
        select: { status: true }
      });
      expect(stillSubmitted?.status).toBe(RequestStatus.SUBMITTED);
    });
  });

  describe("5. Task 6: Request Number, Field-Level Validation, Idempotency & Attachments", () => {
    // Valid decodable 1x1 transparent PNG payload
    const validPngBase64 =
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    it("enforces title (5-120) and description (20-2000) lengths with structured field errors", async () => {
      installMockTokenVerifier();

      const res = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: "abc",
          description: "Too short",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe("VALIDATION_ERROR");
      expect(res.body.error.fields.title).toBeDefined();
      expect(res.body.error.fields.description).toBeDefined();
    });

    it("generates unique human-readable requestNumbers concurrently and honors Idempotency-Key", async () => {
      installMockTokenVerifier();

      const [r1, r2] = await Promise.all([
        request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: `Concurrent request one (${runId})`,
            description: "Testing concurrent unique human-readable request number generation.",
            categoryId: categoryElectricalId,
            campusId: campusAId,
            blockId: blockA1Id
          }),
        request(app)
          .post("/api/v1/requests")
          .set("Authorization", `Bearer ${studentA.token}`)
          .send({
            title: `Concurrent request two (${runId})`,
            description: "Testing concurrent unique human-readable request number generation.",
            categoryId: categoryElectricalId,
            campusId: campusAId,
            blockId: blockA1Id
          })
      ]);

      expect(r1.status).toBe(201);
      expect(r2.status).toBe(201);
      const req1 = r1.body.data.request;
      const req2 = r2.body.data.request;
      createdRequestIds.push(req1.id, req2.id);

      expect(req1.requestNumber).toMatch(/^CF-\d{4}-\d{6}$/);
      expect(req2.requestNumber).toMatch(/^CF-\d{4}-\d{6}$/);
      expect(req1.requestNumber).not.toBe(req2.requestNumber);

      // Idempotency-Key prevents duplicate creation on retry
      const idemKey = `idem-${runId}-1`;
      const firstIdem = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .set("Idempotency-Key", idemKey)
        .send({
          title: `Idempotent request (${runId})`,
          description: "Testing idempotent request submission against double clicks.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      expect(firstIdem.status).toBe(201);
      createdRequestIds.push(firstIdem.body.data.request.id);

      const retryIdem = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .set("Idempotency-Key", idemKey)
        .send({
          title: `Idempotent request (${runId})`,
          description: "Testing idempotent request submission against double clicks.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      expect(retryIdem.status).toBe(201);
      expect(retryIdem.body.data.request.id).toBe(firstIdem.body.data.request.id);
      expect(retryIdem.body.data.request.requestNumber).toBe(
        firstIdem.body.data.request.requestNumber
      );
    });

    it("validates image magic bytes, enforces max 5 / 5MB limits, private access, and cleans up on storage failure", async () => {
      installMockTokenVerifier();

      const createRes = await request(app)
        .post("/api/v1/requests")
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          title: `Attachment test request (${runId})`,
          description: "Testing image attachment validation, private access, and cleanup.",
          categoryId: categoryElectricalId,
          campusId: campusAId,
          blockId: blockA1Id
        });
      expect(createRes.status).toBe(201);
      const reqId = createRes.body.data.request.id;
      createdRequestIds.push(reqId);

      // 1. Reject spoofed content (text pretending to be PNG)
      const spoofRes = await request(app)
        .post(`/api/v1/requests/${reqId}/attachments`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          files: [
            {
              fileName: "fake.png",
              mimeType: "image/png",
              contentBase64: Buffer.from("not actually a png").toString("base64")
            }
          ]
        });
      expect(spoofRes.status).toBe(400);
      expect(spoofRes.body.error.code).toBe("INVALID_ATTACHMENT_CONTENT");

      // 2. Reject > 5 MB file
      const hugeBuf = Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        Buffer.alloc(5 * 1024 * 1024 + 16)
      ]);
      const largeRes = await request(app)
        .post(`/api/v1/requests/${reqId}/attachments`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          files: [
            {
              fileName: "huge.png",
              mimeType: "image/png",
              contentBase64: hugeBuf.toString("base64")
            }
          ]
        });
      expect(largeRes.status).toBe(400);
      expect(largeRes.body.error.code).toBe("ATTACHMENT_TOO_LARGE");

      // 3. Upload valid PNG and verify private access (owner 200, unrelated student 403)
      const uploadRes = await request(app)
        .post(`/api/v1/requests/${reqId}/attachments`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          files: [
            {
              fileName: "photo.png",
              mimeType: "image/png",
              contentBase64: validPngBase64
            }
          ]
        });
      expect(uploadRes.status).toBe(201);
      const attId = uploadRes.body.data.attachments[0].id;

      const ownerGet = await request(app)
        .get(`/api/v1/requests/${reqId}/attachments/${attId}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(ownerGet.status).toBe(200);
      expect(ownerGet.headers["content-type"]).toContain("image/png");

      const otherGet = await request(app)
        .get(`/api/v1/requests/${reqId}/attachments/${attId}`)
        .set("Authorization", `Bearer ${studentB.token}`);
      expect(otherGet.status).toBe(403);

      // 4. Reject exceeding 5 attachments total across the collection
      const exceedRes = await request(app)
        .post(`/api/v1/requests/${reqId}/attachments`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          files: Array.from({ length: 5 }, (_, idx) => ({
            fileName: `extra-${idx}.png`,
            mimeType: "image/png",
            contentBase64: validPngBase64
          }))
        });
      expect(exceedRes.status).toBe(400);
      expect(exceedRes.body.error.code).toBe("ATTACHMENT_LIMIT_EXCEEDED");

      // 5. Storage failure cleans up any written files and leaves no broken DB records
      const savedKeys: string[] = [];
      const deletedKeys: string[] = [];
      setAttachmentStorage({
        async save(key: string) {
          if (savedKeys.length === 1) {
            throw new Error("Simulated storage outage");
          }
          savedKeys.push(key);
        },
        async read() {
          return Buffer.alloc(0);
        },
        async delete(key: string) {
          deletedKeys.push(key);
        }
      });

      const failRes = await request(app)
        .post(`/api/v1/requests/${reqId}/attachments`)
        .set("Authorization", `Bearer ${studentA.token}`)
        .send({
          files: [
            { fileName: "a.png", mimeType: "image/png", contentBase64: validPngBase64 },
            { fileName: "b.png", mimeType: "image/png", contentBase64: validPngBase64 }
          ]
        });
      expect(failRes.status).toBe(500);
      expect(failRes.body.error.code).toBe("ATTACHMENT_UPLOAD_FAILED");
      expect(deletedKeys).toEqual(savedKeys);

      const countAfterFailure = await prisma.requestAttachment.count({
        where: { requestId: reqId }
      });
      expect(countAfterFailure).toBe(1);

      resetAttachmentStorage();
      const delRes = await request(app)
        .delete(`/api/v1/requests/${reqId}/attachments/${attId}`)
        .set("Authorization", `Bearer ${studentA.token}`);
      expect(delRes.status).toBe(200);
    });
  });
});

