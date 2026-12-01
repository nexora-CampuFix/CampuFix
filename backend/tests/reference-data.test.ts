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
import { AccountStatus, RequestStatus, UserRole } from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { createApp } from "../src/app.js";
import { prisma } from "../src/config/prisma.js";
import {
  setTokenVerifier,
  resetTokenVerifier
} from "../src/modules/auth/auth.service.js";
import { resetAllRateLimiters } from "../src/middleware/rateLimiter.js";
import { AppError } from "../src/middleware/errorHandler.js";
import { ensureInitialReferenceData } from "../src/modules/reference-data/reference-data.service.js";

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

describe("CampuFix - P06 Reference Data (Campuses, Locations & Categories)", () => {
  let adminActor: TestActor;
  let studentActor: TestActor;
  let techActor: TestActor;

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
    const actors = [adminActor, studentActor, techActor].filter(Boolean);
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
    adminActor = await createActor(
      "p06admin",
      UserRole.ADMIN,
      "P06 Admin"
    );
    studentActor = await createActor(
      "p06student",
      UserRole.STUDENT,
      "P06 StudentReporterSecret"
    );
    techActor = await createActor(
      "p06tech",
      UserRole.TECHNICIAN,
      "P06 Technician"
    );
  });

  afterEach(() => {
    resetTokenVerifier();
    resetAllRateLimiters();
  });

  afterAll(async () => {
    resetTokenVerifier();
    resetAllRateLimiters();

    if (createdRequestIds.length > 0) {
      await prisma.requestStatusHistory.deleteMany({
        where: { requestId: { in: createdRequestIds } }
      });
      await prisma.maintenanceRequest.deleteMany({
        where: { id: { in: createdRequestIds } }
      });
    }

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
        actor: { email: { in: createdEmails } }
      }
    });

    if (createdEmails.length > 0) {
      await prisma.userProfile.deleteMany({
        where: { email: { in: createdEmails } }
      });
    }
  });

  describe("1. Initial Campuses & Seed Verification", () => {
    it("ensures the two agreed initial campuses ('Engineering Faculty Campus' and 'Main Campus') exist and are returned via GET /api/v1/campuses", async () => {
      installMockTokenVerifier();

      const seeded = await ensureInitialReferenceData();
      const seededNames = seeded.campuses.map((c) => c.name);
      expect(seededNames).toContain("Engineering Faculty Campus");
      expect(seededNames).toContain("Main Campus");
      expect(seeded.categories.length).toBeGreaterThanOrEqual(5);

      const res = await request(app)
        .get("/api/v1/campuses")
        .set("Authorization", `Bearer ${studentActor.token}`);

      expect(res.status).toBe(200);
      const campuses = res.body.data.campuses as Array<{
        id: string;
        name: string;
        code: string;
        isActive: boolean;
      }>;
      const eng = campuses.find((c) => c.name === "Engineering Faculty Campus");
      const main = campuses.find((c) => c.name === "Main Campus");

      expect(eng).toBeDefined();
      expect(eng?.code).toBe("ENG");
      expect(eng?.isActive).toBe(true);

      expect(main).toBeDefined();
      expect(main?.code).toBe("MAIN");
      expect(main?.isActive).toBe(true);
    });
  });

  describe("2. Role Restrictions & Authentication on Reference Data Endpoints", () => {
    it("rejects unauthenticated requests across reference data endpoints with 401 UNAUTHORIZED", async () => {
      const fakeId = "00000000-0000-4000-8000-000000000000";
      const endpoints = [
        { method: "get" as const, path: "/api/v1/campuses" },
        { method: "post" as const, path: "/api/v1/campuses" },
        { method: "get" as const, path: `/api/v1/campuses/${fakeId}/blocks` },
        { method: "post" as const, path: `/api/v1/campuses/${fakeId}/blocks` },
        { method: "get" as const, path: `/api/v1/blocks/${fakeId}/floors` },
        { method: "get" as const, path: `/api/v1/floors/${fakeId}/rooms` },
        { method: "get" as const, path: "/api/v1/categories" },
        { method: "post" as const, path: "/api/v1/categories" },
        { method: "post" as const, path: "/api/v1/locations/validate" }
      ];

      for (const ep of endpoints) {
        const res = await request(app)[ep.method](ep.path);
        expect(res.status).toBe(401);
        expect(res.body.error.code).toBe("UNAUTHORIZED");
      }
    });

    it("rejects STUDENT and TECHNICIAN from creating or updating campuses, blocks, floors, rooms, or categories with 403 FORBIDDEN", async () => {
      installMockTokenVerifier();

      const fakeId = "00000000-0000-4000-8000-000000000000";

      for (const nonAdmin of [studentActor, techActor]) {
        const createCampusRes = await request(app)
          .post("/api/v1/campuses")
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Unauthorized Campus", code: "UNAUTH" });
        expect(createCampusRes.status).toBe(403);
        expect(createCampusRes.body.error.code).toBe("FORBIDDEN");

        const updateCampusRes = await request(app)
          .patch(`/api/v1/campuses/${fakeId}`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ isActive: false });
        expect(updateCampusRes.status).toBe(403);

        const createBlockRes = await request(app)
          .post(`/api/v1/campuses/${fakeId}/blocks`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Unauthorized Block" });
        expect(createBlockRes.status).toBe(403);

        const updateBlockRes = await request(app)
          .patch(`/api/v1/blocks/${fakeId}`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Edited Block" });
        expect(updateBlockRes.status).toBe(403);

        const createFloorRes = await request(app)
          .post(`/api/v1/blocks/${fakeId}/floors`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Unauthorized Floor" });
        expect(createFloorRes.status).toBe(403);

        const updateFloorRes = await request(app)
          .patch(`/api/v1/floors/${fakeId}`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Edited Floor" });
        expect(updateFloorRes.status).toBe(403);

        const createRoomRes = await request(app)
          .post(`/api/v1/floors/${fakeId}/rooms`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Unauthorized Room" });
        expect(createRoomRes.status).toBe(403);

        const updateRoomRes = await request(app)
          .patch(`/api/v1/rooms/${fakeId}`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Edited Room" });
        expect(updateRoomRes.status).toBe(403);

        const createCategoryRes = await request(app)
          .post("/api/v1/categories")
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ name: "Unauthorized Category" });
        expect(createCategoryRes.status).toBe(403);

        const updateCategoryRes = await request(app)
          .patch(`/api/v1/categories/${fakeId}`)
          .set("Authorization", `Bearer ${nonAdmin.token}`)
          .send({ isActive: false });
        expect(updateCategoryRes.status).toBe(403);
      }
    });
  });

  describe("3. Admin Reference Data CRUD & Hierarchy Management", () => {
    let campusAId = "";
    let campusBId = "";
    let blockA1Id = "";
    let blockB1Id = "";
    let floorA1Id = "";
    let floorB1Id = "";
    let roomA101Id = "";
    let roomB201Id = "";
    let categoryId = "";

    it("allows ADMIN to create and update campuses, blocks, floors, rooms, and categories, and enforces uniqueness and active filtering", async () => {
      installMockTokenVerifier();

      // 1. Create Campus A and Campus B
      const campARes = await request(app)
        .post("/api/v1/campuses")
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          name: `P06 Campus Alpha ${runId}`,
          code: `P06A-${runId}`
        });
      expect(campARes.status).toBe(201);
      campusAId = campARes.body.data.campus.id;
      createdCampusIds.push(campusAId);
      expect(campARes.body.data.campus.code).toBe(`P06A-${runId}`.toUpperCase());

      // Duplicate campus name/code is rejected with 409
      const dupCampRes = await request(app)
        .post("/api/v1/campuses")
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          name: `P06 Campus Alpha ${runId}`,
          code: `P06A-${runId}`
        });
      expect(dupCampRes.status).toBe(409);
      expect(dupCampRes.body.error.code).toBe("CAMPUS_ALREADY_EXISTS");

      const campBRes = await request(app)
        .post("/api/v1/campuses")
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          name: `P06 Campus Beta ${runId}`,
          code: `P06B-${runId}`
        });
      expect(campBRes.status).toBe(201);
      campusBId = campBRes.body.data.campus.id;
      createdCampusIds.push(campusBId);

      // 2. Create Block in Campus A and Block in Campus B
      const blkARes = await request(app)
        .post(`/api/v1/campuses/${campusAId}/blocks`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Block 1" });
      expect(blkARes.status).toBe(201);
      blockA1Id = blkARes.body.data.block.id;
      expect(blkARes.body.data.block.campusId).toBe(campusAId);

      // Duplicate block name in same campus -> 409
      const dupBlkRes = await request(app)
        .post(`/api/v1/campuses/${campusAId}/blocks`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Block 1" });
      expect(dupBlkRes.status).toBe(409);
      expect(dupBlkRes.body.error.code).toBe("BLOCK_ALREADY_EXISTS");

      // Same block name in Campus B is allowed
      const blkBRes = await request(app)
        .post(`/api/v1/campuses/${campusBId}/blocks`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Block 1" });
      expect(blkBRes.status).toBe(201);
      blockB1Id = blkBRes.body.data.block.id;

      // 3. Create Floor in Block A1 and Floor in Block B1
      const flrARes = await request(app)
        .post(`/api/v1/blocks/${blockA1Id}/floors`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Floor 1" });
      expect(flrARes.status).toBe(201);
      floorA1Id = flrARes.body.data.floor.id;
      expect(flrARes.body.data.floor.blockId).toBe(blockA1Id);

      const flrBRes = await request(app)
        .post(`/api/v1/blocks/${blockB1Id}/floors`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Floor 2" });
      expect(flrBRes.status).toBe(201);
      floorB1Id = flrBRes.body.data.floor.id;

      // 4. Create Room in Floor A1 and Room in Floor B1
      const rmARes = await request(app)
        .post(`/api/v1/floors/${floorA1Id}/rooms`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Classroom 101" });
      expect(rmARes.status).toBe(201);
      roomA101Id = rmARes.body.data.room.id;
      expect(rmARes.body.data.room.floorId).toBe(floorA1Id);

      const rmBRes = await request(app)
        .post(`/api/v1/floors/${floorB1Id}/rooms`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Classroom 201" });
      expect(rmBRes.status).toBe(201);
      roomB201Id = rmBRes.body.data.room.id;

      // 5. Create and Update Maintenance Category
      const catRes = await request(app)
        .post("/api/v1/categories")
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          name: `P06 Elevators ${runId}`,
          description: "Passenger and service lifts"
        });
      expect(catRes.status).toBe(201);
      categoryId = catRes.body.data.category.id;
      createdCategoryIds.push(categoryId);

      // Update Category description and deactivate, then reactivate
      const deactCatRes = await request(app)
        .patch(`/api/v1/categories/${categoryId}`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({
          description: "Updated lift maintenance description",
          isActive: false
        });
      expect(deactCatRes.status).toBe(200);
      expect(deactCatRes.body.data.category.isActive).toBe(false);

      // Student does not see inactive category even if includeInactive=true is passed
      const studentCatList = await request(app)
        .get("/api/v1/categories?includeInactive=true")
        .set("Authorization", `Bearer ${studentActor.token}`);
      expect(studentCatList.status).toBe(200);
      expect(
        studentCatList.body.data.categories.some(
          (c: { id: string }) => c.id === categoryId
        )
      ).toBe(false);

      // Admin sees inactive category when includeInactive=true
      const adminCatList = await request(app)
        .get("/api/v1/categories?includeInactive=true")
        .set("Authorization", `Bearer ${adminActor.token}`);
      expect(adminCatList.status).toBe(200);
      expect(
        adminCatList.body.data.categories.some(
          (c: { id: string }) => c.id === categoryId
        )
      ).toBe(true);

      // Reactivate category
      const reactCatRes = await request(app)
        .patch(`/api/v1/categories/${categoryId}`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ isActive: true });
      expect(reactCatRes.status).toBe(200);
      expect(reactCatRes.body.data.category.isActive).toBe(true);

      // Verify audit logs were recorded for reference data operations
      const audits = await prisma.auditLog.findMany({
        where: {
          actorUserId: adminActor.id,
          action: {
            in: [
              "CAMPUS_CREATED",
              "BLOCK_CREATED",
              "FLOOR_CREATED",
              "ROOM_CREATED",
              "CATEGORY_CREATED",
              "CATEGORY_UPDATED"
            ]
          }
        }
      });
      expect(audits.length).toBeGreaterThanOrEqual(6);
    });

    it("rejects invalid parent-child relationships on location validation and nested admin endpoints with 400 INVALID_LOCATION_HIERARCHY", async () => {
      installMockTokenVerifier();

      // 1. Block belongs to Campus B, but Campus A is selected
      const wrongCampusBlockRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockB1Id
        });
      expect(wrongCampusBlockRes.status).toBe(400);
      expect(wrongCampusBlockRes.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      // 2. Floor belongs to Block B1, but Block A1 is selected
      const wrongBlockFloorRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorB1Id
        });
      expect(wrongBlockFloorRes.status).toBe(400);
      expect(wrongBlockFloorRes.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      // 3. Room belongs to Floor B1, but Floor A1 is selected
      const wrongFloorRoomRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: roomB201Id
        });
      expect(wrongFloorRoomRes.status).toBe(400);
      expect(wrongFloorRoomRes.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      // 4. Skipped parent level: floorId without blockId
      const skippedBlockRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: null,
          floorId: floorA1Id
        });
      expect(skippedBlockRes.status).toBe(400);
      expect(skippedBlockRes.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      // 5. Skipped parent level: roomId without floorId
      const skippedFloorRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: null,
          roomId: roomA101Id
        });
      expect(skippedFloorRes.status).toBe(400);
      expect(skippedFloorRes.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      // 6. Nested admin update with mismatched parent URL parameter
      const badNestedBlockPatch = await request(app)
        .patch(`/api/v1/campuses/${campusBId}/blocks/${blockA1Id}`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Mismatched Campus Update" });
      expect(badNestedBlockPatch.status).toBe(400);
      expect(badNestedBlockPatch.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      const badNestedFloorPatch = await request(app)
        .patch(`/api/v1/blocks/${blockB1Id}/floors/${floorA1Id}`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Mismatched Block Update" });
      expect(badNestedFloorPatch.status).toBe(400);
      expect(badNestedFloorPatch.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );

      const badNestedRoomPatch = await request(app)
        .patch(`/api/v1/floors/${floorB1Id}/rooms/${roomA101Id}`)
        .set("Authorization", `Bearer ${adminActor.token}`)
        .send({ name: "Mismatched Floor Update" });
      expect(badNestedRoomPatch.status).toBe(400);
      expect(badNestedRoomPatch.body.error.code).toBe(
        "INVALID_LOCATION_HIERARCHY"
      );
    });

    it("supports optional location levels, requests with no room, and common-area locations (corridors, toilets, outdoor areas, shared spaces)", async () => {
      installMockTokenVerifier();

      // 1. Validate Campus-only outdoor common area (no block, no floor, no room)
      const outdoorValidRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: null,
          floorId: null,
          roomId: null,
          additionalLocationDetails:
            "Outdoor walkway lamppost near central courtyard"
        });
      expect(outdoorValidRes.status).toBe(200);
      expect(outdoorValidRes.body.data.valid).toBe(true);
      expect(outdoorValidRes.body.data.location).toMatchObject({
        campus: { id: campusAId },
        block: null,
        floor: null,
        room: null,
        additionalLocationDetails:
          "Outdoor walkway lamppost near central courtyard"
      });

      // 2. Validate Campus + Block shared space (no floor, no room)
      const blockSharedRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: null,
          roomId: null,
          additionalLocationDetails: "Main entrance shared lobby area"
        });
      expect(blockSharedRes.status).toBe(200);
      expect(blockSharedRes.body.data.location.block.id).toBe(blockA1Id);
      expect(blockSharedRes.body.data.location.floor).toBeNull();
      expect(blockSharedRes.body.data.location.room).toBeNull();

      // 3. Validate Campus + Block + Floor with no room (corridor / toilet)
      const floorCommonRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: null,
          additionalLocationDetails: "Floor 1 east corridor and toilet sink"
        });
      expect(floorCommonRes.status).toBe(200);
      expect(floorCommonRes.body.data.location.floor.id).toBe(floorA1Id);
      expect(floorCommonRes.body.data.location.room).toBeNull();

      // 4. Validate full Campus + Block + Floor + Room hierarchy
      const fullRoomRes = await request(app)
        .post("/api/v1/locations/validate")
        .set("Authorization", `Bearer ${studentActor.token}`)
        .send({
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: roomA101Id,
          additionalLocationDetails: "Front projector screen"
        });
      expect(fullRoomRes.status).toBe(200);
      expect(fullRoomRes.body.data.location.room.id).toBe(roomA101Id);

      // 5. Create MaintenanceRequests with no room (outdoor area and floor corridor/toilet)
      // and verify retrieval via GET /api/v1/requests/:requestId across roles
      const outdoorRequest = await prisma.maintenanceRequest.create({
        data: {
          requestNumber: `CF-REF-${runId}-1`,
          title: `Broken outdoor bench (${runId})`,
          description: "Wooden bench slats are cracked in the outdoor area.",
          categoryId,
          campusId: campusAId,
          blockId: null,
          floorId: null,
          roomId: null,
          additionalLocationDetails: "Outdoor courtyard shared seating area",
          requesterId: studentActor.id,
          assignedTechnicianId: techActor.id,
          status: RequestStatus.ASSIGNED
        }
      });
      createdRequestIds.push(outdoorRequest.id);

      const corridorToiletRequest = await prisma.maintenanceRequest.create({
        data: {
          requestNumber: `CF-REF-${runId}-2`,
          title: `Leaking toilet faucet on Floor 1 (${runId})`,
          description: "Continuous water leak in the Floor 1 common toilet.",
          categoryId,
          campusId: campusAId,
          blockId: blockA1Id,
          floorId: floorA1Id,
          roomId: null,
          additionalLocationDetails: "Floor 1 corridor near west restrooms",
          requesterId: studentActor.id,
          assignedTechnicianId: techActor.id,
          status: RequestStatus.ASSIGNED
        }
      });
      createdRequestIds.push(corridorToiletRequest.id);

      // Verify student retrieval of outdoor request (no block, floor, or room)
      const studentOutdoorRes = await request(app)
        .get(`/api/v1/requests/${outdoorRequest.id}`)
        .set("Authorization", `Bearer ${studentActor.token}`);
      expect(studentOutdoorRes.status).toBe(200);
      expect(studentOutdoorRes.body.data.request).toMatchObject({
        id: outdoorRequest.id,
        campusId: campusAId,
        blockId: null,
        block: null,
        floorId: null,
        floor: null,
        roomId: null,
        room: null,
        additionalLocationDetails: "Outdoor courtyard shared seating area"
      });

      // Verify technician retrieval of corridor/toilet request (block + floor, no room, zero reporter leakage)
      const techCorridorRes = await request(app)
        .get(`/api/v1/requests/${corridorToiletRequest.id}`)
        .set("Authorization", `Bearer ${techActor.token}`);
      expect(techCorridorRes.status).toBe(200);
      expect(techCorridorRes.body.data.request).toMatchObject({
        id: corridorToiletRequest.id,
        campusId: campusAId,
        blockId: blockA1Id,
        floorId: floorA1Id,
        roomId: null,
        room: null,
        additionalLocationDetails: "Floor 1 corridor near west restrooms"
      });
      const serializedTech = JSON.stringify(techCorridorRes.body);
      expect(serializedTech).not.toContain(studentActor.id);
      expect(serializedTech).not.toContain(studentActor.email);
      expect(serializedTech).not.toContain(studentActor.displayName);
    });
  });
});

