import { describe, expect, it } from "vitest";
import {
  createMaintenanceRequestSchema,
  updateRequestPrioritySchema
} from "../src/modules/maintenance-requests/maintenance-request.schema.js";

const valid = {
  title: "Projector stopped working",
  description: "The classroom projector no longer powers on.",
  categoryId: "11111111-1111-4111-8111-111111111111",
  campusId: "22222222-2222-4222-8222-222222222222",
  blockId: "33333333-3333-4333-8333-333333333333"
};

describe("Beta 1.0 new-request validation (no database)", () => {
  it("requires a building for new submissions", () => {
    expect(createMaintenanceRequestSchema.safeParse({ ...valid, blockId: undefined }).success).toBe(false);
    expect(createMaintenanceRequestSchema.safeParse({ ...valid, blockId: null }).success).toBe(false);
    expect(createMaintenanceRequestSchema.safeParse(valid).success).toBe(true);
  });

  it("enforces title and description lengths", () => {
    expect(createMaintenanceRequestSchema.safeParse({ ...valid, title: "four" }).success).toBe(false);
    expect(createMaintenanceRequestSchema.safeParse({ ...valid, title: "x".repeat(121) }).success).toBe(false);
    expect(createMaintenanceRequestSchema.safeParse({ ...valid, description: "too short" }).success).toBe(false);
  });

  it("rejects URGENT priority changes", () => {
    expect(updateRequestPrioritySchema.safeParse({ priority: "URGENT" }).success).toBe(false);
    for (const priority of ["LOW", "MEDIUM", "HIGH"]) {
      expect(updateRequestPrioritySchema.safeParse({ priority }).success).toBe(true);
    }
  });
});
