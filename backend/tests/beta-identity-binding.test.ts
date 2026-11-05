import { describe, expect, it, vi, beforeEach } from "vitest";
import type { User } from "@supabase/supabase-js";

const mocks = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  create: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    userProfile: {
      findUnique: mocks.findUnique,
      update: mocks.update,
      create: mocks.create
    }
  }
}));

import { getOrCreateProfileForAuthUser } from "../src/modules/auth/auth.service.js";

const authUser = {
  id: "auth-new",
  email: "example@campufix.test",
  user_metadata: {},
  app_metadata: {}
} as User;

describe("Phase 0 identity binding regression (no database)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("does not overwrite a different Auth ID on email match", async () => {
    mocks.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "historical-profile",
        email: authUser.email,
        authUserId: "auth-original",
        role: "ADMIN"
      });

    await expect(getOrCreateProfileForAuthUser(authUser)).rejects.toMatchObject({
      statusCode: 409,
      code: "IDENTITY_RECONCILIATION_REQUIRED"
    });
    expect(mocks.update).not.toHaveBeenCalled();
    expect(mocks.create).not.toHaveBeenCalled();
  });

  it("rejects a pre-created unbound profile without trusted provisioning proof", async () => {
    mocks.findUnique
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        id: "precreated-profile",
        email: authUser.email,
        authUserId: null,
        role: "TECHNICIAN"
      });

    await expect(getOrCreateProfileForAuthUser(authUser)).rejects.toMatchObject({
      statusCode: 409,
      code: "IDENTITY_RECONCILIATION_REQUIRED"
    });
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it("reuses an exact existing Auth binding", async () => {
    const profile = {
      id: "known-profile",
      authUserId: authUser.id,
      email: authUser.email,
      role: "STUDENT_STAFF"
    };
    mocks.findUnique.mockResolvedValueOnce(profile);
    await expect(getOrCreateProfileForAuthUser(authUser)).resolves.toBe(profile);
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
