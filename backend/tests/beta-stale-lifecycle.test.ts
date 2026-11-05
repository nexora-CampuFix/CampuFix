import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountStatus, RequestStatus, UserRole } from "@prisma/client";
import type { UserProfile } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  updateMany: vi.fn(),
  historyCreate: vi.fn(),
  audit: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    maintenanceRequest: { findUnique: mocks.findUnique },
    $transaction: async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        maintenanceRequest: { updateMany: mocks.updateMany },
        requestStatusHistory: { create: mocks.historyCreate }
      })
  }
}));
vi.mock("../src/modules/audit/audit.service.js", () => ({
  recordAuditLog: mocks.audit
}));

import {
  cancelMaintenanceRequest,
  reviewMaintenanceRequest
} from "../src/modules/maintenance-requests/maintenance-request.service.js";

function actor(role: UserRole): UserProfile {
  return {
    id: "owner-1",
    role,
    accountStatus: AccountStatus.ACTIVE
  } as UserProfile;
}

describe("Beta lifecycle stale-state protection (database-independent mocks)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.updateMany.mockResolvedValue({ count: 0 });
    mocks.findUnique.mockResolvedValue({
      id: "request-1",
      requesterId: "owner-1",
      assignedTechnicianId: null,
      status: RequestStatus.SUBMITTED,
      priority: null
    });
  });

  it("returns 409 when a concurrent review has already changed status", async () => {
    await expect(
      reviewMaintenanceRequest(actor(UserRole.ADMIN), "request-1")
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_REQUEST_STATE"
    });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });

  it("returns 409 when a concurrent cancellation loses the conditional update", async () => {
    await expect(
      cancelMaintenanceRequest(actor(UserRole.STUDENT_STAFF), "request-1")
    ).rejects.toMatchObject({
      statusCode: 409,
      code: "STALE_REQUEST_STATE"
    });
    expect(mocks.historyCreate).not.toHaveBeenCalled();
    expect(mocks.audit).not.toHaveBeenCalled();
  });
});
