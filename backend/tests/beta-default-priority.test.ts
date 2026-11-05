import { describe, expect, it, vi } from "vitest";
import { AccountStatus, RequestPriority, UserRole } from "@prisma/client";
import type { UserProfile } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  category: vi.fn(),
  create: vi.fn(),
  statusHistory: vi.fn(),
  findUniqueOrThrow: vi.fn(),
  audit: vi.fn(),
  validateLocation: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    maintenanceCategory: { findUnique: mocks.category },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        maintenanceRequest: {
          create: mocks.create,
          findUniqueOrThrow: mocks.findUniqueOrThrow
        },
        requestStatusHistory: { create: mocks.statusHistory }
      })
  }
}));
vi.mock("../src/modules/audit/audit.service.js", () => ({
  recordAuditLog: mocks.audit
}));
vi.mock("../src/modules/reference-data/reference-data.service.js", () => ({
  validateLocationHierarchy: mocks.validateLocation
}));
vi.mock("../src/modules/maintenance-requests/maintenance-request.dto.js", () => ({
  toStudentMaintenanceRequestDto: (row: unknown) => row
}));

import { createMaintenanceRequest } from "../src/modules/maintenance-requests/maintenance-request.service.js";

describe("Beta new-request priority default (no database)", () => {
  it("persists MEDIUM on new submissions without changing historical rows", async () => {
    vi.resetAllMocks();
    mocks.category.mockResolvedValue({ id: "category-1", isActive: true });
    mocks.validateLocation.mockResolvedValue({
      campus: { id: "campus-1" },
      block: { id: "building-1" },
      floor: null,
      room: null,
      additionalLocationDetails: null
    });
    mocks.create.mockResolvedValue({ id: "request-1" });
    mocks.statusHistory.mockResolvedValue({ id: "history-1" });
    mocks.findUniqueOrThrow.mockResolvedValue({
      id: "request-1",
      status: "SUBMITTED",
      priority: "MEDIUM",
      campusId: "campus-1",
      blockId: "building-1",
      floorId: null,
      roomId: null,
      categoryId: "category-1"
    });

    await createMaintenanceRequest(
      {
        id: "requester-1",
        role: UserRole.STUDENT_STAFF,
        accountStatus: AccountStatus.ACTIVE
      } as UserProfile,
      {
        title: "Broken classroom projector",
        description: "The projector fails to power on.",
        categoryId: "category-1",
        campusId: "campus-1",
        blockId: "building-1",
        floorId: null,
        roomId: null,
        additionalLocationDetails: null
      }
    );

    expect(mocks.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          priority: RequestPriority.MEDIUM,
          blockId: "building-1"
        })
      })
    );
  });
});
