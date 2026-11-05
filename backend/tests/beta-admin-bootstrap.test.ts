import { beforeEach, describe, expect, it, vi } from "vitest";

// Deterministic in-memory transaction harness: verifies the CLI service's
// eligibility and failure behavior, NOT PostgreSQL advisory-lock semantics.
const mocks = vi.hoisted(() => ({
  state: null as null | { id: number; state: string; authUserId?: string; profileId?: string },
  profiles: [] as Array<{ id: string; role: string; authUserId: string }>,
  authCreate: vi.fn(),
  failProfileCreate: false,
  claimWrites: 0,
  auditWrites: 0,
  locked: Promise.resolve() as Promise<unknown>,
  transaction: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: {
    $transaction: mocks.transaction
  }
}));

vi.mock("../src/config/supabase.js", () => ({
  getSupabaseAdminClient: () => ({
    auth: { admin: { createUser: mocks.authCreate } }
  })
}));

import { seedInitialAdmin } from "../src/modules/admin/admin-seed.service.js";

const config = {
  email: "admin@isolated.invalid",
  password: "an-isolated-password",
  configuredSecret: "an-isolated-secret-of-adequate-length",
  providedSecret: "an-isolated-secret-of-adequate-length"
};

function tx() {
  return {
    $queryRaw: async () => [{ locked: true }],
    adminBootstrapState: {
      findUnique: async () => mocks.state,
      create: async ({ data }: { data: { id: number; state: string } }) => {
        if (mocks.state) throw new Error("singleton conflict");
        mocks.state = { ...data };
        mocks.claimWrites++;
        return mocks.state;
      },
      updateMany: async ({ where, data }: { where: { state: string }; data: Record<string, string> }) => {
        if (!mocks.state || mocks.state.state !== where.state) return { count: 0 };
        mocks.state = { ...mocks.state, ...data };
        return { count: 1 };
      }
    },
    userProfile: {
      findFirst: async ({ where }: { where?: { role?: string } }) =>
        mocks.profiles.find((p) => !where?.role || p.role === where.role) ?? null,
      findUnique: async () => null,
      create: async ({ data }: { data: { authUserId: string; role: string } }) => {
        if (mocks.failProfileCreate) throw new Error("isolated profile insertion failure");
        const p = { id: "profile-1", ...data };
        mocks.profiles.push(p);
        return p;
      }
    },
    auditLog: { create: async () => { mocks.auditWrites++; } }
  };
}

describe("Durable bootstrap service behavior (isolated transaction mocks)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.state = null;
    mocks.profiles = [];
    mocks.failProfileCreate = false;
    mocks.claimWrites = 0;
    mocks.auditWrites = 0;
    mocks.locked = Promise.resolve();
    mocks.transaction.mockImplementation(async (callback: (tx: ReturnType<typeof tx>) => Promise<unknown>) => {
      // Serialize each simulated transaction; a real PostgreSQL concurrency
      // test is separately required to verify advisory lock behavior.
      const previous = mocks.locked;
      let release!: () => void;
      mocks.locked = new Promise<void>((resolve) => { release = resolve; });
      await previous;
      try { return await callback(tx()); } finally { release(); }
    });
    mocks.authCreate.mockResolvedValue({
      data: { user: { id: "auth-admin-1" } },
      error: null
    });
  });

  it("allows exactly one initial bootstrap even when concurrent callers race", async () => {
    const results = await Promise.allSettled([
      seedInitialAdmin(config),
      seedInitialAdmin(config)
    ]);
    expect(results.filter((r) => r.status === "fulfilled" && r.value === "CREATED")).toHaveLength(1);
    expect(results.every((r) => r.status === "rejected" || r.value === "CREATED" || r.value === "BOOTSTRAP_DISABLED")).toBe(true);
    expect(mocks.authCreate).toHaveBeenCalledTimes(1);
    expect(mocks.claimWrites).toBe(1);
    expect(mocks.state?.state).toBe("COMPLETED");
    expect(mocks.auditWrites).toBe(1);
  });

  it("never re-enables bootstrap after all administrators are removed", async () => {
    expect(await seedInitialAdmin(config)).toBe("CREATED");
    mocks.profiles = [];
    expect(await seedInitialAdmin(config)).toBe("BOOTSTRAP_DISABLED");
    expect(mocks.authCreate).toHaveBeenCalledTimes(1);
  });

  it("fails closed after Auth creation failure, requiring operator reconciliation", async () => {
    mocks.authCreate.mockResolvedValueOnce({
      data: { user: null }, error: { message: "simulated failure" }
    });
    await expect(seedInitialAdmin(config)).rejects.toThrow(/operator review/);
    expect(mocks.state?.state).toBe("CLAIMED");
    await expect(seedInitialAdmin(config)).rejects.toThrow(/operator reconciliation/);
    expect(mocks.authCreate).toHaveBeenCalledTimes(1);
  });

  it("preserves the claim when SQL profile creation fails after Auth succeeds", async () => {
    mocks.failProfileCreate = true;
    await expect(seedInitialAdmin(config)).rejects.toThrow(/profile insertion failure/);
    expect(mocks.state?.state).toBe("CLAIMED");
    await expect(seedInitialAdmin(config)).rejects.toThrow(/operator reconciliation/);
    expect(mocks.authCreate).toHaveBeenCalledTimes(1);
  });

  it("requires privileged recovery on an existing installation with no administrator", async () => {
    mocks.profiles = [{ id: "student-1", role: "STUDENT_STAFF", authUserId: "auth-1" }];
    await expect(seedInitialAdmin(config)).rejects.toThrow(/privileged reconciliation/);
    expect(mocks.authCreate).not.toHaveBeenCalled();
  });
});
