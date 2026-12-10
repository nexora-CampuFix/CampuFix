import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  AccountStatus,
  RequestPriority,
  RequestStatus,
  UserProfile,
  UserRole
} from "@prisma/client";

const auditMock = vi.hoisted(() => ({
  recordAuditLog: vi.fn().mockResolvedValue(undefined)
}));

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    findUnique: vi.fn(),
    findUniqueOrThrow: vi.fn()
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

import {
  cancelMaintenanceRequest,
  closeMaintenanceRequest,
  getAccessibleRequestById,
  getAccessibleRequestStatusHistory,
  reassignTechnicianForRequest,
  resolveMaintenanceRequest,
  startMaintenanceWork
} from "../src/modules/maintenance-requests/maintenance-request.service.js";
import { deleteRequestAttachment } from "../src/modules/maintenance-requests/maintenance-request.attachments.js";

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";
const ATTACHMENT_ID = "22222222-2222-4222-8222-222222222222";
const REQUESTER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TECH1_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const TECH2_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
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

function createInitialState(
  overrides: Partial<SimulatedRequestState> = {}
): SimulatedRequestState {
  const now = new Date("2026-12-10T10:00:00.000Z");
  return {
    id: REQUEST_ID,
    requestNumber: "CF-2026-000042",
    title: "Broken ceiling fan in Lab 201",
    description: "The ceiling fan wobbles loudly and needs immediate inspection.",
    categoryId: "33333333-3333-4333-8333-333333333333",
    campusId: "44444444-4444-4444-8444-444444444444",
    blockId: "55555555-5555-4555-8555-555555555555",
    floorId: null,
    roomId: null,
    additionalLocationDetails: null,
    requesterId: REQUESTER_ID,
    assignedTechnicianId: TECH1_ID,
    status: RequestStatus.ASSIGNED,
    priority: RequestPriority.HIGH,
    resolutionNotes: null,
    createdAt: now,
    updatedAt: now,
    resolvedAt: null,
    closedAt: null,
    statusHistories: [
      {
        id: "hist-1",
        requestId: REQUEST_ID,
        actorUserId: REQUESTER_ID,
        previousStatus: null,
        newStatus: RequestStatus.SUBMITTED,
        note: "Initial request submission",
        createdAt: now
      },
      {
        id: "hist-2",
        requestId: REQUEST_ID,
        actorUserId: ADMIN_ID,
        previousStatus: RequestStatus.APPROVED,
        newStatus: RequestStatus.ASSIGNED,
        note: "Assigned to Tech One",
        createdAt: now
      }
    ],
    assignmentHistories: [
      {
        id: "assign-1",
        requestId: REQUEST_ID,
        actorUserId: ADMIN_ID,
        previousTechnicianId: null,
        newTechnicianId: TECH1_ID,
        createdAt: now
      }
    ],
    ...overrides
  };
}

function buildRowForSelect(state: SimulatedRequestState) {
  const techName =
    state.assignedTechnicianId === TECH1_ID
      ? "Tech One"
      : state.assignedTechnicianId === TECH2_ID
        ? "Tech Two"
        : null;

  return {
    ...state,
    category: { id: state.categoryId, name: "Electrical", description: null },
    campus: { id: state.campusId, name: "Main Campus", code: "MAIN" },
    block: { id: state.blockId, name: "Block A" },
    floor: null,
    room: null,
    requester: {
      id: REQUESTER_ID,
      email: "student@campufix.test",
      displayName: "Student Requester",
      role: UserRole.STUDENT
    },
    assignedTechnician:
      state.assignedTechnicianId && techName
        ? { id: state.assignedTechnicianId, displayName: techName }
        : null,
    attachments: [],
    statusHistories: state.statusHistories.map((h) => ({
      ...h,
      actor: h.actorUserId
        ? {
            id: h.actorUserId,
            email: `${h.actorUserId.slice(0, 4)}@campufix.test`,
            displayName: "Actor",
            role: h.actorUserId === ADMIN_ID ? UserRole.ADMIN : UserRole.TECHNICIAN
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
        ? {
            id: a.newTechnicianId,
            displayName: a.newTechnicianId === TECH2_ID ? "Tech Two" : "Tech One"
          }
        : null
    }))
  };
}

/**
 * Installs a serialized in-memory transaction harness that simulates PostgreSQL
 * row-level `SELECT ... FOR UPDATE` locking on `maintenance_requests`.
 */
function installInMemoryDb(
  state: SimulatedRequestState,
  options: { forceZeroUpdateCount?: boolean; onFirstLockAcquired?: () => void } = {}
) {
  let lockChain: Promise<void> = Promise.resolve();
  let lockCalls = 0;

  prismaMock.maintenanceRequest.findUnique.mockImplementation(async ({ where }) => {
    if (where.id !== state.id) return null;
    return buildRowForSelect(state);
  });

  prismaMock.maintenanceRequest.findUniqueOrThrow.mockImplementation(async ({ where }) => {
    if (where.id !== state.id) throw new Error("Not found");
    return buildRowForSelect(state);
  });

  prismaMock.requestStatusHistory.findMany.mockImplementation(async () =>
    state.statusHistories.map((h) => ({
      ...h,
      actor: h.actorUserId
        ? {
            id: h.actorUserId,
            email: "actor@campufix.test",
            displayName: "Actor",
            role: UserRole.TECHNICIAN
          }
        : null
    }))
  );

  prismaMock.userProfile.findUnique.mockImplementation(async ({ where }) => {
    if (where.id === TECH2_ID) {
      return {
        id: TECH2_ID,
        displayName: "Tech Two",
        role: UserRole.TECHNICIAN,
        accountStatus: AccountStatus.ACTIVE
      };
    }
    return null;
  });

  prismaMock.$transaction.mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) => {
    let releaseLock!: () => void;
    const prev = lockChain;
    lockChain = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    await prev;

    const tx = {
      $queryRaw: vi.fn().mockImplementation(async () => {
        lockCalls += 1;
        if (lockCalls === 1 && options.onFirstLockAcquired) {
          options.onFirstLockAcquired();
        }
        // Yield briefly to ensure overlapping promises contend on the lock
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
          const matchesTech =
            where.assignedTechnicianId === undefined ||
            where.assignedTechnicianId === state.assignedTechnicianId;
          const matchesRequester =
            where.requesterId === undefined || where.requesterId === state.requesterId;

          if (!matchesId || !matchesStatus || !matchesTech || !matchesRequester) {
            return { count: 0 };
          }

          if (data.status !== undefined) state.status = data.status;
          if (data.assignedTechnicianId !== undefined) {
            state.assignedTechnicianId = data.assignedTechnicianId;
          }
          if (data.resolutionNotes !== undefined) {
            state.resolutionNotes = data.resolutionNotes;
          }
          if (data.resolvedAt !== undefined) {
            state.resolvedAt = data.resolvedAt;
          }
          state.updatedAt = new Date();
          return { count: 1 };
        })
      },
      requestStatusHistory: {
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
      },
      requestAttachment: {
        findFirst: vi.fn().mockResolvedValue(null),
        delete: vi.fn()
      }
    };

    try {
      return await fn(tx);
    } finally {
      releaseLock();
    }
  });

  return {
    getLockCalls: () => lockCalls
  };
}

describe("Technician Work Progress & Resolution Lifecycle (Isolated)", () => {
  const requester = makeProfile(REQUESTER_ID, UserRole.STUDENT, "Student Requester");
  const staffUser = makeProfile(REQUESTER_ID, UserRole.STAFF, "Staff Requester");
  const admin = makeProfile(ADMIN_ID, UserRole.ADMIN, "Admin User");
  const tech1 = makeProfile(TECH1_ID, UserRole.TECHNICIAN, "Tech One");
  const tech2 = makeProfile(TECH2_ID, UserRole.TECHNICIAN, "Tech Two");
  const suspendedTech = makeProfile(
    TECH1_ID,
    UserRole.TECHNICIAN,
    "Suspended Tech",
    AccountStatus.SUSPENDED
  );

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("1. Enforces ASSIGNED -> IN_PROGRESS -> RESOLVED with actor, server timestamp, and tracking visibility", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    const harness = installInMemoryDb(state);

    const started = await startMaintenanceWork(tech1, REQUEST_ID, {
      note: "Arrived at Lab 201 to inspect ceiling fan"
    });
    expect(started.status).toBe(RequestStatus.IN_PROGRESS);
    expect(harness.getLockCalls()).toBe(1);
    expect(state.statusHistories.at(-1)).toMatchObject({
      actorUserId: TECH1_ID,
      previousStatus: RequestStatus.ASSIGNED,
      newStatus: RequestStatus.IN_PROGRESS,
      note: "Arrived at Lab 201 to inspect ceiling fan"
    });
    expect(state.statusHistories.at(-1)?.createdAt).toBeInstanceOf(Date);

    const resolved = await resolveMaintenanceRequest(tech1, REQUEST_ID, {
      resolutionNotes: "Tightened mounting bracket and balanced fan blades.",
      note: "Fan tested and operating quietly"
    });
    expect(resolved.status).toBe(RequestStatus.RESOLVED);
    expect(resolved.resolutionNotes).toBe(
      "Tightened mounting bracket and balanced fan blades."
    );
    expect(resolved.resolvedAt).toBeTruthy();
    expect(harness.getLockCalls()).toBe(2);
    expect(state.statusHistories.at(-1)).toMatchObject({
      actorUserId: TECH1_ID,
      previousStatus: RequestStatus.IN_PROGRESS,
      newStatus: RequestStatus.RESOLVED,
      note: "Fan tested and operating quietly"
    });

    // Authorized requester can view persisted progress and history via tracking endpoints
    const requesterView = await getAccessibleRequestById(requester, REQUEST_ID);
    expect(requesterView.status).toBe(RequestStatus.RESOLVED);
    expect(requesterView.resolutionNotes).toBe(
      "Tightened mounting bracket and balanced fan blades."
    );

    const requesterHistory = await getAccessibleRequestStatusHistory(requester, REQUEST_ID);
    expect(requesterHistory.map((h) => h.newStatus)).toEqual([
      RequestStatus.SUBMITTED,
      RequestStatus.ASSIGNED,
      RequestStatus.IN_PROGRESS,
      RequestStatus.RESOLVED
    ]);
  });

  it("2. Rejects unauthorized, unassigned, or suspended callers without mutating status or history", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    installInMemoryDb(state);
    const initialHistoryCount = state.statusHistories.length;

    for (const actor of [requester, staffUser, admin, tech2, suspendedTech]) {
      await expect(startMaintenanceWork(actor, REQUEST_ID)).rejects.toMatchObject({
        statusCode: 403
      });
    }

    state.status = RequestStatus.IN_PROGRESS;
    for (const actor of [requester, staffUser, admin, tech2, suspendedTech]) {
      await expect(
        resolveMaintenanceRequest(actor, REQUEST_ID, {
          resolutionNotes: "Unauthorized attempt",
          note: null
        })
      ).rejects.toMatchObject({
        statusCode: 403
      });
    }

    expect(state.status).toBe(RequestStatus.IN_PROGRESS);
    expect(state.statusHistories).toHaveLength(initialHistoryCount);
  });

  it("3. Rejects invalid transitions without changing the request or history", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    installInMemoryDb(state);
    const initialHistoryCount = state.statusHistories.length;

    // Cannot skip IN_PROGRESS and resolve directly from ASSIGNED
    await expect(
      resolveMaintenanceRequest(tech1, REQUEST_ID, {
        resolutionNotes: "Skipping start",
        note: null
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });
    expect(state.status).toBe(RequestStatus.ASSIGNED);
    expect(state.statusHistories).toHaveLength(initialHistoryCount);

    // Cannot start from APPROVED or IN_PROGRESS
    state.status = RequestStatus.APPROVED;
    await expect(startMaintenanceWork(tech1, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    state.status = RequestStatus.IN_PROGRESS;
    await expect(startMaintenanceWork(tech1, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });
    expect(state.statusHistories).toHaveLength(initialHistoryCount);
  });

  it("4. Enforces RESOLVED as final and read-only (blocks post-resolution transitions and admin attachment deletion)", async () => {
    const state = createInitialState({
      status: RequestStatus.RESOLVED,
      resolutionNotes: "Completed repair",
      resolvedAt: new Date("2026-12-10T11:00:00.000Z")
    });
    installInMemoryDb(state);
    const initialHistoryCount = state.statusHistories.length;

    await expect(startMaintenanceWork(tech1, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    await expect(
      resolveMaintenanceRequest(tech1, REQUEST_ID, {
        resolutionNotes: "Double resolve",
        note: null
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    await expect(closeMaintenanceRequest(admin, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    await expect(
      reassignTechnicianForRequest(admin, REQUEST_ID, {
        technicianId: TECH2_ID,
        note: null
      })
    ).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    await expect(cancelMaintenanceRequest(requester, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });

    await expect(
      deleteRequestAttachment(admin, REQUEST_ID, ATTACHMENT_ID)
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "ATTACHMENT_MUTATION_LOCKED"
    });

    expect(state.status).toBe(RequestStatus.RESOLVED);
    expect(state.statusHistories).toHaveLength(initialHistoryCount);
  });

  it("5. Prevents duplicate status history on concurrent /start calls", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    installInMemoryDb(state);
    const beforeCount = state.statusHistories.length;

    const results = await Promise.allSettled([
      startMaintenanceWork(tech1, REQUEST_ID, { note: "Call 1" }),
      startMaintenanceWork(tech1, REQUEST_ID, { note: "Call 2" })
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });
    expect(state.status).toBe(RequestStatus.IN_PROGRESS);
    expect(state.statusHistories).toHaveLength(beforeCount + 1);
  });

  it("6. Prevents duplicate status history on concurrent /resolve calls", async () => {
    const state = createInitialState({ status: RequestStatus.IN_PROGRESS });
    installInMemoryDb(state);
    const beforeCount = state.statusHistories.length;

    const results = await Promise.allSettled([
      resolveMaintenanceRequest(tech1, REQUEST_ID, {
        resolutionNotes: "First resolution",
        note: null
      }),
      resolveMaintenanceRequest(tech1, REQUEST_ID, {
        resolutionNotes: "Second resolution",
        note: null
      })
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 400,
      code: "INVALID_STATUS_TRANSITION"
    });
    expect(state.status).toBe(RequestStatus.RESOLVED);
    expect(state.resolutionNotes).toBe("First resolution");
    expect(state.statusHistories).toHaveLength(beforeCount + 1);
  });

  it("7. Blocks a stale technician if reassignment acquires the lock first before /start runs", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    let staleStartPromise!: ReturnType<typeof startMaintenanceWork>;

    installInMemoryDb(state, {
      onFirstLockAcquired: () => {
        // Trigger stale tech1 /start while admin's reassignment holds the row lock
        staleStartPromise = startMaintenanceWork(tech1, REQUEST_ID, {
          note: "Stale start from Tech One"
        });
      }
    });

    const reassignPromise = reassignTechnicianForRequest(admin, REQUEST_ID, {
      technicianId: TECH2_ID,
      note: "Handed over to Tech Two"
    });

    const reassignRes = await Promise.allSettled([reassignPromise]);
    const [staleStartRes] = await Promise.allSettled([staleStartPromise]);

    expect(reassignRes[0]!.status).toBe("fulfilled");
    expect(staleStartRes.status).toBe("rejected");
    expect((staleStartRes as PromiseRejectedResult).reason).toMatchObject({
      statusCode: 403,
      code: "FORBIDDEN"
    });
    expect(state.assignedTechnicianId).toBe(TECH2_ID);
    expect(state.status).toBe(RequestStatus.ASSIGNED);
  });

  it("8. Defense-in-depth: rejects with 409 CONCURRENT_MODIFICATION and writes no history if conditional updateMany matches 0 rows", async () => {
    const state = createInitialState({ status: RequestStatus.ASSIGNED });
    installInMemoryDb(state, { forceZeroUpdateCount: true });
    const beforeCount = state.statusHistories.length;

    await expect(startMaintenanceWork(tech1, REQUEST_ID)).rejects.toMatchObject({
      statusCode: 409,
      code: "CONCURRENT_MODIFICATION"
    });
    expect(state.statusHistories).toHaveLength(beforeCount);
  });
});
