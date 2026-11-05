import { describe, expect, it } from "vitest";
import { RequestStatus } from "@prisma/client";
import {
  CANCELLABLE_REQUEST_STATUSES,
  REJECTABLE_REQUEST_STATUSES
} from "../src/modules/maintenance-requests/maintenance-request.service.js";

describe("Beta 1.0 lifecycle authorization preconditions (no database)", () => {
  it("permits requester cancellation only before first approval", () => {
    expect(CANCELLABLE_REQUEST_STATUSES).toEqual([
      RequestStatus.SUBMITTED,
      RequestStatus.UNDER_REVIEW
    ]);
    for (const state of ["APPROVED", "ASSIGNED", "IN_PROGRESS", "RESOLVED", "REJECTED", "CANCELLED"]) {
      expect(CANCELLABLE_REQUEST_STATUSES).not.toContain(state);
    }
  });

  it("permits administrative rejection only from UNDER_REVIEW", () => {
    expect(REJECTABLE_REQUEST_STATUSES).toEqual([RequestStatus.UNDER_REVIEW]);
  });
});
