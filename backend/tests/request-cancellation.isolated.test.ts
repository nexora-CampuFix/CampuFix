import { describe, it, expect, beforeEach, vi } from "vitest";
import request from "supertest";
import {
  AccountStatus,
  RequestPriority,
  RequestStatus,
  UserProfile,
  UserRole
} from "@prisma/client";
import type { User } from "@supabase/supabase-js";
import { AppError } from "../src/middleware/errorHandler.js";

const auditMock = vi.hoisted(() => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined)
}));

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn(),
    findMany: vi.fn(),
    count: vi.fn()
  },
  requestStatusHistory: {
    findMany: vi.fn()
  },
  userProfile: {
    findUnique: vi.fn()
  },
  $transaction: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: prismaMock
}));

vi.mock("../src/modules/audit/audit.service.js", () => auditMock);

import { createApp } from "../src/app.js";
import {
  resetTokenVerifier,
  setTokenVerifier
} from "../src/modules/auth/auth.service.js";
import { resetAllRateLimiters } from "../src/middleware/rateLimiter.js";
import {
  approveMaintenanceRequest,
  assignTechnicianToRequest,
  cancelMaintenanceRequest,
  getAccessibleRequestById,
  getAccessibleRequestStatusHistory,
  listAccessibleRequests,
  rejectMaintenanceRequest,
  reviewMaintenanceRequest,
  updateMaintenanceRequestPriority
} from "../src/modules/maintenance-requests/maintenance-request.service.js";

const app = createApp();

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";
const MISSING_REQUEST_ID = "99999999-9999-4999-8999-999999999999";
const STUDENT_OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const STAFF_OWNER_ID = "abababab-abab-4aba-8aba-abababababab";
const OTHER_STUDENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const TECH1_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const ADMIN_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function makeProfile(
  id: string,
  role: UserRole,
  displayName: string,
  accountStatus: AccountStatus = AccountStatus.ACTIVE
): UserProfile {
  const now = new Date("2026-12-10T00:00:00.000Z");
  return {
    id,
    authUserId: `auth-${id}`,
    email: `${role.toLowerCase()}-${id.slice(0, 4)}@campufix.test`,
    displayName,
    role,
    accountStatus,
    createdAt: now,
    updatedAt: now
  };
}

interface SimulatedRequestState {
  id: string;
  requestNumber: string;
  title: string;
  description: string;
  categoryId: string;
  campusId: string;
  blockId: string;
  floorId: string | null;
  roomId: string | null;
  additionalLocationDetails: string | null;
  requesterId: string;
  assignedTechnicianId: string | null;
  status: RequestStatus;
  priority: RequestPriority;
  resolutionNotes: string | null;
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
  closedAt: Date | null;
  statusHistories: Array<{
    id: string;
    requestId: string;
    actorUserId: string | null;
    previousStatus: RequestStatus | null;
    newStatus: RequestStatus;
    note: string | null;
    createdAt: Date;
  }>;
  assignmentHistories: Array<{
    id: string;
    requestId: string;
    actorUserId: string | null;
    previousTechnicianId: string | null;
    newTechnicianId: string | null;
    createdAt: Date;
  }>;
}

const SUBMITTED_AT = new Date("2026-12-10T09:30:00.000Z");

function createInitialState(
  overrides: Partial<SimulatedRequestState> = {}
): SimulatedRequestState {
  const requesterId = overrides.requesterId ?? STUDENT_OWNER_ID;
  return {
    id: REQUEST_ID,
    requestNumber: "CF-2026-000123",
    title: "Flickering hallway fluorescent light",
    description: "The ceiling fixture near Room 204 flickers continuously.",
    categoryId: "33333333-3333-4333-8333-333333333333",
    campusId: "44444444-4444-4444-8444-444444444444",
    blockId: "55555555-5555-4555-8555-555555555555",
    floorId: null,
    roomId: null,
    additionalLocationDetails: "Second floor north corridor",
    requesterId,
    assignedTechnicianId: null,
    status: RequestStatus.SUBMITTED,
    priority: RequestPriority.MEDIUM,
    resolutionNotes: null,
    createdAt: SUBMITTED_AT,
    updatedAt: SUBMITTED_AT,
    resolvedAt: null,
    closedAt: null,
    statusHistories: [
      {
        id: "hist-1",
        requestId: REQUEST_ID,
        actorUserId: requesterId,
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED,
        note: "Initial request submission",
        createdAt: SUBMITTED_AT
      }
    ],
    assignmentHistories: [],
    ...overrides
  };
}

function buildRowForSelect(state: SimulatedRequestState) {
  return {
    ...state,
    category: { id: state.categoryId, name: "Electrical", description: null },
    campus: { id: state.campusId, name: "Main Campus", code: "MAIN" },
    block: { id: state.blockId, name: "Block A" },
    floor: null,
    room: null,
    requester: {
      id: state.requesterId,
      email: "owner@campufix.test",
      displayName: "Original Requester",
      role:
        state.requesterId === STAFF_OWNER_ID
          ? UserRole.STAFF
          : UserRole.STUDENT
    },
    assignedTechnician: state.assignedTechnicianId
      ? { id: state.assignedTechnicianId, displayName: "Tech One" }
      : null,
    attachments: [],
    statusHistories: state.statusHistories.map((h) => ({
      ...h,
      actor: h.actorUserId
        ? {
            id: h.actorUserId,
            email: `${h.actorUserId.slice(0, 4)}@campufix.test`,
            displayName: "Actor",
            role:
              h.actorUserId === ADMIN_ID
                ? UserRole.ADMIN
                : h.actorUserId === TECH1_ID
                  ? UserRole.TECHNICIAN
                  : h.actorUserId === STAFF_OWNER_ID
                    ? UserRole.STAFF
                    : UserRole.STUDENT
          }
        : null
    })),
    assignmentHistories: state.assignmentHistories.map((a) => ({
      ...a,
      actor: {
        id: ADMIN_ID,
        email: "admin@campufix.test",
        displayName: "Admin",
        role: UserRole.ADMIN
      },
      previousTechnician: a.previousTechnicianId
        ? { id: a.previousTechnicianId, displayName: "Tech One" }
        : null,
      newTechnician: a.newTechnicianId
        ? { id: a.newTechnicianId, displayName: "Tech One" }
        : null
    }))
  };
}

function matchesStatusHistoryFilter(
  row: SimulatedRequestState["statusHistories"][number],
  where: {
    requestId?: string;
    newStatus?: RequestStatus;
    previousStatus?: RequestStatus;
    OR?: Array<{ newStatus?: RequestStatus; previousStatus?: RequestStatus }>;
  }
): boolean {
  if (where.requestId && row.requestId !== where.requestId) return false;
  if (where.newStatus && row.newStatus !== where.newStatus) return false;
  if (where.previousStatus && row.previousStatus !== where.previousStatus) {
    return false;
  }
  if (where.OR && where.OR.length > 0) {
    return where.OR.some(
      (clause) =>
        (clause.newStatus !== undefined && row.newStatus === clause.newStatus) ||
        (clause.previousStatus !== undefined &&
          row.previousStatus === clause.previousStatus)
    );
  }
  return true;
}

/**
 * Serialized in-memory transaction harness simulating PostgreSQL row-level
 * `SELECT ... FOR UPDATE` locking on `maintenance_requests` plus durable
 * `RequestStatusHistory` and `AssignmentHistory` tables.
 */
function installInMemoryDb(
  state: SimulatedRequestState,
  profiles: UserProfile[] = [],
  options: { forceZeroUpdateCount?: boolean } = {}
) {
  let lockChain: Promise<void> = Promise.resolve();
  let lockCalls = 0;

  const byAuthId = new Map(profiles.map((p) => [p.authUserId, p]));
  const byId = new Map(profiles.map((p) => [p.id, p]));

  prismaMock.userProfile.findUnique.mockImplementation(async ({ where }) => {
    if (where.authUserId) return byAuthId.get(where.authUserId) ?? null;
    if (where.id) return byId.get(where.id) ?? null;
    return null;
  });

  prismaMock.maintenanceRequest.findUnique.mockImplementation(async ({ where }) => {
    if (where.id !== state.id) return null;
    return buildRowForSelect(state);
  });

  prismaMock.maintenanceRequest.findUniqueOrThrow.mockImplementation(async ({ where }) => {
    if (where.id !== state.id) throw new Error("Not found");
    return buildRowForSelect(state);
  });

  prismaMock.maintenanceRequest.findMany.mockImplementation(async ({ where }) => {
    if (where?.requesterId && where.requesterId !== state.requesterId) return [];
    if (
      where?.assignedTechnicianId &&
      where.assignedTechnicianId !== state.assignedTechnicianId
    ) {
      return [];
    }
    if (where?.status && where.status !== state.status) return [];
    return [buildRowForSelect(state)];
  });

  prismaMock.maintenanceRequest.count.mockImplementation(async ({ where }) => {
    if (where?.requesterId && where.requesterId !== state.requesterId) return 0;
    if (
      where?.assignedTechnicianId &&
      where.assignedTechnicianId !== state.assignedTechnicianId
    ) {
      return 0;
    }
    if (where?.status && where.status !== state.status) return 0;
    return 1;
  });

  prismaMock.requestStatusHistory.findMany.mockImplementation(async ({ where }) => {
    if (where?.requestId && where.requestId !== state.id) return [];
    return buildRowForSelect(state).statusHistories;
  });

  prismaMock.$transaction.mockImplementation(
    async (fn: (tx: unknown) => Promise<unknown>) => {
      let releaseLock!: () => void;
      const prev = lockChain;
      lockChain = new Promise<void>((resolve) => {
        releaseLock = resolve;
      });

      await prev;

      const tx = {
        $queryRaw: vi.fn().mockImplementation(async () => {
          lockCalls += 1;
          await Promise.resolve();
          return [{ id: state.id }];
        }),
        maintenanceRequest: {
          findUnique: vi.fn().mockImplementation(async ({ where }) => {
            if (where.id !== state.id) return null;
            return {
              id: state.id,
              requesterId: state.requesterId,
              assignedTechnicianId: state.assignedTechnicianId,
              status: state.status,
              priority: state.priority
            };
          }),
          findUniqueOrThrow: vi.fn().mockImplementation(async ({ where }) => {
            if (where.id !== state.id) throw new Error("Not found");
            return buildRowForSelect(state);
          }),
          updateMany: vi.fn().mockImplementation(async ({ where, data }) => {
            if (options.forceZeroUpdateCount) {
              return { count: 0 };
            }
            const matchesId = where.id === state.id;
            const matchesStatus = !where.status || where.status === state.status;
            const matchesRequester =
              where.requesterId === undefined ||
              where.requesterId === state.requesterId;
            const matchesTech =
              where.assignedTechnicianId === undefined ||
              where.assignedTechnicianId === state.assignedTechnicianId;

            if (!matchesId || !matchesStatus || !matchesRequester || !matchesTech) {
              return { count: 0 };
            }

            if (data.status !== undefined) state.status = data.status;
            if (data.priority !== undefined) state.priority = data.priority;
            if (data.assignedTechnicianId !== undefined) {
              state.assignedTechnicianId = data.assignedTechnicianId;
            }
            state.updatedAt = new Date();
            return { count: 1 };
          })
        },
        requestStatusHistory: {
          count: vi.fn().mockImplementation(async ({ where }) => {
            return state.statusHistories.filter((row) =>
              matchesStatusHistoryFilter(row, where)
            ).length;
          }),
          create: vi.fn().mockImplementation(async ({ data }) => {
            const row = {
              id: `hist-${state.statusHistories.length + 1}`,
              requestId: data.requestId,
              actorUserId: data.actorUserId ?? null,
              previousStatus: data.previousStatus ?? null,
              newStatus: data.newStatus,
              note: data.note ?? null,
              createdAt: new Date()
            };
            state.statusHistories.push(row);
            return row;
          })
        },
        assignmentHistory: {
          count: vi.fn().mockImplementation(async ({ where }) => {
            return state.assignmentHistories.filter(
              (row) => !where?.requestId || row.requestId === where.requestId
            ).length;
          }),
          create: vi.fn().mockImplementation(async ({ data }) => {
            const row = {
              id: `assign-${state.assignmentHistories.length + 1}`,
              requestId: data.requestId,
              actorUserId: data.actorUserId ?? null,
              previousTechnicianId: data.previousTechnicianId ?? null,
              newTechnicianId: data.newTechnicianId ?? null,
              createdAt: new Date()
            };
            state.assignmentHistories.push(row);
            return row;
          })
        }
      };

      try {
        return await fn(tx);
      } finally {
        releaseLock();
      }
    }
  );

  return {
    getLockCalls: () => lockCalls
  };
}

describe("Requester Maintenance Request Cancellation (Isolated Verification)", () => {
  const studentOwner = makeProfile(STUDENT_OWNER_ID, UserRole.STUDENT, "Alice Student");
  const staffOwner = makeProfile(STAFF_OWNER_ID, UserRole.STAFF, "Bob Staff");
  const suspendedOwner = makeProfile(
    STUDENT_OWNER_ID,
    UserRole.STUDENT,
    "Suspended Student",
    AccountStatus.SUSPENDED
  );
  const otherStudent = makeProfile(OTHER_STUDENT_ID, UserRole.STUDENT, "Charlie Other");
  const tech1 = makeProfile(TECH1_ID, UserRole.TECHNICIAN, "Tech One");
  const admin = makeProfile(ADMIN_ID, UserRole.ADMIN, "Admin One");
  const allProfiles = [studentOwner, staffOwner, otherStudent, tech1, admin];

  function installHttpAuth(profiles: UserProfile[] = allProfiles) {
    const byToken = new Map(profiles.map((p) => [`token-${p.id}`, p]));
    setTokenVerifier({
      async verifyToken(token: string): Promise<User> {
        const actor = byToken.get(token);
        if (!actor) {
          throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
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

  beforeEach(() => {
    vi.clearAllMocks();
    resetTokenVerifier();
    resetAllRateLimiters();
  });

  describe("1. Eligible Pre-Approval Cancellation (STUDENT & STAFF) and Record Preservation", () => {
    it("allows original STUDENT requester to cancel from SUBMITTED, preserving UUID, requestNumber, owner, createdAt, and prior history", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles);
      installHttpAuth();

      const res = await request(app)
        .post(`/api/v1/requests/${REQUEST_ID}/cancel`)
        .set("Authorization", `Bearer token-${studentOwner.id}`)
        .send({ confirmed: true, note: "Issue resolved on its own" });

      expect(res.status).toBe(200);
      expect(res.body.data.message).toContain("CF-2026-000123");
      expect(res.body.data.request).toMatchObject({
        id: REQUEST_ID,
        requestNumber: "CF-2026-000123",
        requesterId: STUDENT_OWNER_ID,
        createdAt: SUBMITTED_AT.toISOString(),
        status: RequestStatus.CANCELLED
      });

      // Previous history preserved + new cancellation history appended with actor & timestamp
      expect(state.statusHistories).toHaveLength(2);
      expect(state.statusHistories[0]).toMatchObject({
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED
      });
      expect(state.statusHistories[1]).toMatchObject({
        requestId: REQUEST_ID,
        actorUserId: STUDENT_OWNER_ID,
        previousStatus: RequestStatus.SUBMITTED,
        newStatus: RequestStatus.CANCELLED,
        note: "Issue resolved on its own"
      });
      expect(state.statusHistories[1]!.createdAt).toBeInstanceOf(Date);

      // Audit log captured
      expect(auditMock.recordAuditLog).toHaveBeenCalledTimes(1);
      expect(auditMock.recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: STUDENT_OWNER_ID,
          action: "REQUEST_CANCELLED",
          targetType: "MaintenanceRequest",
          targetId: REQUEST_ID,
          metadata: expect.objectContaining({
            requestNumber: "CF-2026-000123",
            previousStatus: RequestStatus.SUBMITTED,
            newStatus: RequestStatus.CANCELLED
          })
        })
      );
    });

    it("allows original STAFF requester to cancel from UNDER_REVIEW before approval or assignment", async () => {
      const state = createInitialState({
        requesterId: STAFF_OWNER_ID,
        status: RequestStatus.UNDER_REVIEW,
        statusHistories: [
          {
            id: "hist-1",
            requestId: REQUEST_ID,
            actorUserId: STAFF_OWNER_ID,
            previousStatus: null,
            newStatus: RequestStatus.SUBMITTED,
            note: "Initial request submission",
            createdAt: SUBMITTED_AT
          },
          {
            id: "hist-2",
            requestId: REQUEST_ID,
            actorUserId: ADMIN_ID,
            previousStatus: RequestStatus.SUBMITTED,
            newStatus: RequestStatus.UNDER_REVIEW,
            note: "Moved to review",
            createdAt: new Date("2026-12-10T10:00:00.000Z")
          }
        ]
      });
      installInMemoryDb(state, allProfiles);

      const dto = await cancelMaintenanceRequest(staffOwner, REQUEST_ID, {
        confirmed: true,
        note: "No longer needed"
      });

      expect(dto.status).toBe(RequestStatus.CANCELLED);
      expect(dto.id).toBe(REQUEST_ID);
      expect(dto.requestNumber).toBe("CF-2026-000123");
      expect(dto.requesterId).toBe(STAFF_OWNER_ID);
      expect(dto.createdAt).toBe(SUBMITTED_AT.toISOString());
      expect(state.statusHistories).toHaveLength(3);
      expect(state.statusHistories[2]).toMatchObject({
        actorUserId: STAFF_OWNER_ID,
        previousStatus: RequestStatus.UNDER_REVIEW,
        newStatus: RequestStatus.CANCELLED,
        note: "No longer needed"
      });
    });

    it("rejects explicit unconfirmed cancellation payloads (confirmed: false or non-boolean) with 400 VALIDATION_ERROR", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles);
      installHttpAuth();

      const unconfirmedRes = await request(app)
        .post(`/api/v1/requests/${REQUEST_ID}/cancel`)
        .set("Authorization", `Bearer token-${studentOwner.id}`)
        .send({ confirmed: false, note: "Accidental click" });

      expect(unconfirmedRes.status).toBe(400);
      expect(unconfirmedRes.body.error.code).toBe("VALIDATION_ERROR");
      expect(state.status).toBe(RequestStatus.SUBMITTED);
      expect(state.statusHistories).toHaveLength(1);

      const badTypeRes = await request(app)
        .post(`/api/v1/requests/${REQUEST_ID}/cancel`)
        .set("Authorization", `Bearer token-${studentOwner.id}`)
        .send({ confirmed: "yes" });

      expect(badTypeRes.status).toBe(400);
      expect(badTypeRes.body.error.code).toBe("VALIDATION_ERROR");
      expect(state.status).toBe(RequestStatus.SUBMITTED);
    });
  });

  describe("2. Permanent Durable Lifecycle Locks (Approval & Technician Assignment) and Terminal States", () => {
    it("rejects cancellation in APPROVED and ASSIGNED with 409 CANCELLATION_LOCKED", async () => {
      for (const lockedStatus of [RequestStatus.APPROVED, RequestStatus.ASSIGNED]) {
        const state = createInitialState({
          status: lockedStatus,
          assignedTechnicianId:
            lockedStatus === RequestStatus.ASSIGNED ? TECH1_ID : null
        });
        installInMemoryDb(state, allProfiles);

        await expect(
          cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
            confirmed: true,
            note: null
          })
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "CANCELLATION_LOCKED"
        });

        expect(state.status).toBe(lockedStatus);
        expect(state.statusHistories).toHaveLength(1);
      }
    });

    it("permanently locks cancellation if prior APPROVED status exists in history even when current status is UNDER_REVIEW or SUBMITTED", async () => {
      for (const revertedStatus of [
        RequestStatus.SUBMITTED,
        RequestStatus.UNDER_REVIEW
      ]) {
        const state = createInitialState({
          status: revertedStatus,
          assignedTechnicianId: null,
          statusHistories: [
            {
              id: "hist-1",
              requestId: REQUEST_ID,
              actorUserId: STUDENT_OWNER_ID,
              previousStatus: null,
              newStatus: RequestStatus.SUBMITTED,
              note: "Initial",
              createdAt: SUBMITTED_AT
            },
            {
              id: "hist-2",
              requestId: REQUEST_ID,
              actorUserId: ADMIN_ID,
              previousStatus: RequestStatus.UNDER_REVIEW,
              newStatus: RequestStatus.APPROVED,
              note: "Approved by admin",
              createdAt: new Date("2026-12-10T10:00:00.000Z")
            }
          ]
        });
        installInMemoryDb(state, allProfiles);

        await expect(
          cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
            confirmed: true,
            note: null
          })
        ).rejects.toMatchObject({
          statusCode: 409,
          code: "CANCELLATION_LOCKED"
        });

        expect(state.status).toBe(revertedStatus);
        expect(state.statusHistories).toHaveLength(2);
      }
    });

    it("permanently locks cancellation if prior technician assignment exists in AssignmentHistory even when assignment is removed and status is UNDER_REVIEW", async () => {
      const state = createInitialState({
        status: RequestStatus.UNDER_REVIEW,
        assignedTechnicianId: null,
        assignmentHistories: [
          {
            id: "assign-1",
            requestId: REQUEST_ID,
            actorUserId: ADMIN_ID,
            previousTechnicianId: null,
            newTechnicianId: TECH1_ID,
            createdAt: new Date("2026-12-10T10:05:00.000Z")
          }
        ]
      });
      installInMemoryDb(state, allProfiles);

      await expect(
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: null
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "CANCELLATION_LOCKED"
      });

      expect(state.status).toBe(RequestStatus.UNDER_REVIEW);
      expect(state.statusHistories).toHaveLength(1);
    });

    it("permanently locks cancellation if assignedTechnicianId is set or prior ASSIGNED status history exists", async () => {
      // Case A: assignedTechnicianId is set despite SUBMITTED status
      const stateWithTech = createInitialState({
        status: RequestStatus.SUBMITTED,
        assignedTechnicianId: TECH1_ID
      });
      installInMemoryDb(stateWithTech, allProfiles);

      await expect(
        cancelMaintenanceRequest(studentOwner, REQUEST_ID)
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "CANCELLATION_LOCKED"
      });

      // Case B: prior ASSIGNED transition in status history despite UNDER_REVIEW + null technician
      const stateWithAssignedHist = createInitialState({
        status: RequestStatus.UNDER_REVIEW,
        assignedTechnicianId: null,
        statusHistories: [
          {
            id: "hist-1",
            requestId: REQUEST_ID,
            actorUserId: STUDENT_OWNER_ID,
            previousStatus: null,
            newStatus: RequestStatus.SUBMITTED,
            note: "Initial",
            createdAt: SUBMITTED_AT
          },
          {
            id: "hist-2",
            requestId: REQUEST_ID,
            actorUserId: ADMIN_ID,
            previousStatus: RequestStatus.APPROVED,
            newStatus: RequestStatus.ASSIGNED,
            note: "Assigned",
            createdAt: new Date("2026-12-10T10:05:00.000Z")
          }
        ]
      });
      installInMemoryDb(stateWithAssignedHist, allProfiles);

      await expect(
        cancelMaintenanceRequest(studentOwner, REQUEST_ID)
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "CANCELLATION_LOCKED"
      });
    });

    it("rejects cancellation of IN_PROGRESS, RESOLVED, REJECTED, CLOSED (400 INVALID_STATUS_TRANSITION) and CANCELLED (409 REQUEST_ALREADY_CANCELLED)", async () => {
      for (const nonCancellable of [
        RequestStatus.IN_PROGRESS,
        RequestStatus.RESOLVED,
        RequestStatus.REJECTED,
        RequestStatus.CLOSED
      ]) {
        const state = createInitialState({ status: nonCancellable });
        installInMemoryDb(state, allProfiles);

        await expect(
          cancelMaintenanceRequest(studentOwner, REQUEST_ID)
        ).rejects.toMatchObject({
          statusCode: 400,
          code: "INVALID_STATUS_TRANSITION"
        });
        expect(state.status).toBe(nonCancellable);
        expect(state.statusHistories).toHaveLength(1);
      }

      const cancelledState = createInitialState({ status: RequestStatus.CANCELLED });
      installInMemoryDb(cancelledState, allProfiles);

      await expect(
        cancelMaintenanceRequest(studentOwner, REQUEST_ID)
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "REQUEST_ALREADY_CANCELLED"
      });
      expect(cancelledState.statusHistories).toHaveLength(1);
      expect(auditMock.recordAuditLog).not.toHaveBeenCalled();
    });
  });

  describe("3. Authorization, Ownership & Safe Identifier Handling (No Information Disclosure)", () => {
    it("rejects unauthenticated callers (401), suspended owners (403), non-owners (403), ADMIN (403), and TECHNICIAN (403) without leaking private details", async () => {
      const state = createInitialState({
        status: RequestStatus.SUBMITTED,
        title: "Secret Dorm Leak Info",
        description: "Private details that must never leak to unauthorized callers."
      });
      installInMemoryDb(state, [
        studentOwner,
        otherStudent,
        tech1,
        admin,
        suspendedOwner
      ]);
      installHttpAuth([studentOwner, otherStudent, tech1, admin]);

      // Unauthenticated
      const unauthRes = await request(app)
        .post(`/api/v1/requests/${REQUEST_ID}/cancel`)
        .send({ confirmed: true });
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.body.error.code).toBe("UNAUTHORIZED");

      // Suspended owner (service level)
      await expect(
        cancelMaintenanceRequest(suspendedOwner, REQUEST_ID)
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "ACCOUNT_SUSPENDED"
      });

      // Another student, technician, and admin (both on existing and nonexistent IDs)
      for (const actor of [otherStudent, tech1, admin]) {
        const res = await request(app)
          .post(`/api/v1/requests/${REQUEST_ID}/cancel`)
          .set("Authorization", `Bearer token-${actor.id}`)
          .send({ confirmed: true });

        expect(res.status).toBe(403);
        expect(res.body.error.code).toBe("FORBIDDEN");

        const serialized = JSON.stringify(res.body);
        expect(serialized).not.toContain(state.title);
        expect(serialized).not.toContain(state.description);
        expect(serialized).not.toContain(state.requestNumber);
        expect(serialized).not.toContain(STUDENT_OWNER_ID);
      }

      // Non-requester roles (ADMIN, TECHNICIAN) get 403 even on nonexistent UUIDs (cannot probe existence)
      for (const nonRequester of [tech1, admin]) {
        const probeRes = await request(app)
          .post(`/api/v1/requests/${MISSING_REQUEST_ID}/cancel`)
          .set("Authorization", `Bearer token-${nonRequester.id}`)
          .send({ confirmed: true });
        expect(probeRes.status).toBe(403);
        expect(probeRes.body.error.code).toBe("FORBIDDEN");
      }

      expect(state.status).toBe(RequestStatus.SUBMITTED);
      expect(state.statusHistories).toHaveLength(1);
    });

    it("handles invalid UUIDs (400 VALIDATION_ERROR) and nonexistent UUIDs (404 REQUEST_NOT_FOUND) safely", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles);
      installHttpAuth();

      const invalidIdRes = await request(app)
        .post("/api/v1/requests/not-a-valid-uuid/cancel")
        .set("Authorization", `Bearer token-${studentOwner.id}`)
        .send({ confirmed: true });
      expect(invalidIdRes.status).toBe(400);
      expect(invalidIdRes.body.error.code).toBe("VALIDATION_ERROR");

      const missingIdRes = await request(app)
        .post(`/api/v1/requests/${MISSING_REQUEST_ID}/cancel`)
        .set("Authorization", `Bearer token-${studentOwner.id}`)
        .send({ confirmed: true });
      expect(missingIdRes.status).toBe(404);
      expect(missingIdRes.body.error.code).toBe("REQUEST_NOT_FOUND");
      expect(JSON.stringify(missingIdRes.body)).not.toContain(state.requestNumber);
    });
  });

  describe("4. Visibility in Personal & Admin History and Removal from Active Work", () => {
    it("keeps cancelled request visible in requester and admin history/details while blocking all active workflow transitions", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles);

      const cancelled = await cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
        confirmed: true,
        note: "Withdrawn before review"
      });
      expect(cancelled.status).toBe(RequestStatus.CANCELLED);

      // Visible in personal list & details & status history
      const personalList = await listAccessibleRequests(studentOwner, {
        page: 1,
        limit: 25
      });
      expect(personalList.requests).toHaveLength(1);
      expect(personalList.requests[0]!.status).toBe(RequestStatus.CANCELLED);

      const personalDetail = await getAccessibleRequestById(
        studentOwner,
        REQUEST_ID
      );
      expect(personalDetail.status).toBe(RequestStatus.CANCELLED);
      expect(personalDetail.requestNumber).toBe("CF-2026-000123");

      const personalHistory = await getAccessibleRequestStatusHistory(
        studentOwner,
        REQUEST_ID
      );
      expect(personalHistory).toHaveLength(2);
      expect(personalHistory[1]!.newStatus).toBe(RequestStatus.CANCELLED);

      // Visible in admin history & details
      const adminDetail = await getAccessibleRequestById(admin, REQUEST_ID);
      expect(adminDetail.status).toBe(RequestStatus.CANCELLED);

      // Not visible in technician active queue
      const techList = await listAccessibleRequests(tech1, {
        page: 1,
        limit: 25
      });
      expect(techList.requests).toHaveLength(0);

      // Blocked from entering active work
      await expect(
        reviewMaintenanceRequest(admin, REQUEST_ID)
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_STATUS_TRANSITION" });

      await expect(
        approveMaintenanceRequest(admin, REQUEST_ID)
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_STATUS_TRANSITION" });

      await expect(
        rejectMaintenanceRequest(admin, REQUEST_ID)
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_STATUS_TRANSITION" });

      await expect(
        updateMaintenanceRequestPriority(admin, REQUEST_ID, {
          priority: RequestPriority.URGENT
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_STATUS_TRANSITION" });

      await expect(
        assignTechnicianToRequest(admin, REQUEST_ID, {
          technicianId: TECH1_ID,
          note: null
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_STATUS_TRANSITION" });
    });
  });

  describe("5. Atomic Concurrency Protection (Repeated Cancel, Concurrent Approval & Assignment)", () => {
    it("serializes repeated concurrent cancellation attempts so exactly one succeeds and one receives 409 REQUEST_ALREADY_CANCELLED with zero duplicate history", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      const harness = installInMemoryDb(state, allProfiles);

      const results = await Promise.allSettled([
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Attempt 1"
        }),
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Attempt 2"
        })
      ]);

      const fulfilled = results.filter((r) => r.status === "fulfilled");
      const rejected = results.filter((r) => r.status === "rejected");

      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
        statusCode: 409,
        code: "REQUEST_ALREADY_CANCELLED"
      });
      expect(state.status).toBe(RequestStatus.CANCELLED);
      expect(
        state.statusHistories.filter((h) => h.newStatus === RequestStatus.CANCELLED)
      ).toHaveLength(1);
      expect(auditMock.recordAuditLog).toHaveBeenCalledTimes(1);
      expect(harness.getLockCalls()).toBe(2);
    });

    it("enforces mutual exclusion when admin approval races with requester cancellation (approve wins -> cancel rejected with 409 CANCELLATION_LOCKED)", async () => {
      const state = createInitialState({ status: RequestStatus.UNDER_REVIEW });
      const harness = installInMemoryDb(state, allProfiles);

      const [approveResult, cancelResult] = await Promise.allSettled([
        approveMaintenanceRequest(admin, REQUEST_ID, { note: "Admin approved" }),
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Concurrent cancel"
        })
      ]);

      expect(approveResult.status).toBe("fulfilled");
      expect(cancelResult.status).toBe("rejected");
      expect((cancelResult as PromiseRejectedResult).reason).toMatchObject({
        statusCode: 409,
        code: "CANCELLATION_LOCKED"
      });

      expect(state.status).toBe(RequestStatus.APPROVED);
      expect(
        state.statusHistories.some((h) => h.newStatus === RequestStatus.CANCELLED)
      ).toBe(false);
      expect(
        state.statusHistories.filter((h) => h.newStatus === RequestStatus.APPROVED)
      ).toHaveLength(1);
      expect(harness.getLockCalls()).toBe(2);
    });

    it("enforces mutual exclusion when requester cancellation races with admin approval (cancel wins -> approve rejected with 400 INVALID_STATUS_TRANSITION)", async () => {
      const state = createInitialState({ status: RequestStatus.UNDER_REVIEW });
      const harness = installInMemoryDb(state, allProfiles);

      const [cancelResult, approveResult] = await Promise.allSettled([
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Cancel won lock first"
        }),
        approveMaintenanceRequest(admin, REQUEST_ID, { note: "Concurrent approve" })
      ]);

      expect(cancelResult.status).toBe("fulfilled");
      expect(approveResult.status).toBe("rejected");
      expect((approveResult as PromiseRejectedResult).reason).toMatchObject({
        statusCode: 400,
        code: "INVALID_STATUS_TRANSITION"
      });

      expect(state.status).toBe(RequestStatus.CANCELLED);
      expect(
        state.statusHistories.some((h) => h.newStatus === RequestStatus.APPROVED)
      ).toBe(false);
      expect(
        state.statusHistories.filter((h) => h.newStatus === RequestStatus.CANCELLED)
      ).toHaveLength(1);
      expect(harness.getLockCalls()).toBe(2);
    });

    it("enforces mutual exclusion when technician assignment races with requester cancellation", async () => {
      const state = createInitialState({ status: RequestStatus.APPROVED });
      const harness = installInMemoryDb(state, allProfiles);

      const [assignResult, cancelResult] = await Promise.allSettled([
        assignTechnicianToRequest(admin, REQUEST_ID, {
          technicianId: TECH1_ID,
          note: "Assigning tech"
        }),
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Stale cancel during assign"
        })
      ]);

      expect(assignResult.status).toBe("fulfilled");
      expect(cancelResult.status).toBe("rejected");
      expect((cancelResult as PromiseRejectedResult).reason).toMatchObject({
        statusCode: 409,
        code: "CANCELLATION_LOCKED"
      });
      expect(state.status).toBe(RequestStatus.ASSIGNED);
      expect(state.assignedTechnicianId).toBe(TECH1_ID);
      expect(harness.getLockCalls()).toBe(2);
    });

    it("serializes concurrent review and cancel cleanly without corrupting previousStatus", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles);

      const [reviewResult, cancelResult] = await Promise.allSettled([
        reviewMaintenanceRequest(admin, REQUEST_ID, { note: "Start review" }),
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: "Cancel right after review"
        })
      ]);

      expect(reviewResult.status).toBe("fulfilled");
      expect(cancelResult.status).toBe("fulfilled");
      expect(state.status).toBe(RequestStatus.CANCELLED);
      expect(state.statusHistories).toHaveLength(3);
      expect(state.statusHistories[1]).toMatchObject({
        previousStatus: RequestStatus.SUBMITTED,
        newStatus: RequestStatus.UNDER_REVIEW
      });
      expect(state.statusHistories[2]).toMatchObject({
        previousStatus: RequestStatus.UNDER_REVIEW,
        newStatus: RequestStatus.CANCELLED
      });
    });

    it("rejects with 409 CONCURRENT_MODIFICATION without appending history if conditional updateMany matches 0 rows", async () => {
      const state = createInitialState({ status: RequestStatus.SUBMITTED });
      installInMemoryDb(state, allProfiles, { forceZeroUpdateCount: true });

      await expect(
        cancelMaintenanceRequest(studentOwner, REQUEST_ID, {
          confirmed: true,
          note: null
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: "CONCURRENT_MODIFICATION"
      });

      expect(state.status).toBe(RequestStatus.SUBMITTED);
      expect(state.statusHistories).toHaveLength(1);
      expect(auditMock.recordAuditLog).not.toHaveBeenCalled();
    });
  });
});
