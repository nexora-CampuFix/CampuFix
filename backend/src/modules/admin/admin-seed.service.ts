import { timingSafeEqual } from "crypto";
import { AccountStatus, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { getSupabaseAdminClient } from "../../config/supabase.js";

export interface AdminSeedConfig {
  email?: string | undefined;
  password?: string | undefined;
  displayName?: string | undefined;
  /** ADMIN_SEED_SECRET configured in the trusted backend environment. */
  configuredSecret?: string | undefined;
  /** Secret supplied by the operator on the command line (--confirm). */
  providedSecret?: string | undefined;
}

export type AdminSeedOutcome = "CREATED" | "ALREADY_EXISTS" | "BOOTSTRAP_DISABLED";

export class AdminSeedError extends Error {}

const MIN_SECRET_LENGTH = 16;
const MIN_PASSWORD_LENGTH = 12;

function secretsMatch(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Creates the first ADMIN account. Trusted backend use only (CLI script).
 * - Requires configured secret (>=16 chars) and matching operator confirmation.
 * - Password comes from configuration; nothing secret is returned or logged.
 * - Idempotent: if any ADMIN already exists, nothing is created.
 */
export async function seedInitialAdmin(config: AdminSeedConfig): Promise<AdminSeedOutcome> {
  const { configuredSecret, providedSecret } = config;
  if (!configuredSecret || configuredSecret.length < MIN_SECRET_LENGTH) {
    throw new AdminSeedError(
      `ADMIN_SEED_SECRET must be configured with at least ${MIN_SECRET_LENGTH} characters.`
    );
  }
  if (!providedSecret || !secretsMatch(configuredSecret, providedSecret)) {
    throw new AdminSeedError("Seed confirmation secret is missing or does not match ADMIN_SEED_SECRET.");
  }

  const email = config.email?.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new AdminSeedError("ADMIN_SEED_EMAIL must be configured with a valid email address.");
  }
  if (!config.password || config.password.length < MIN_PASSWORD_LENGTH) {
    throw new AdminSeedError(
      `ADMIN_SEED_PASSWORD must be configured with at least ${MIN_PASSWORD_LENGTH} characters.`
    );
  }

  // Claim eligibility atomically before creating an external Supabase Auth user.
  // An existing non-admin installation is not a fresh installation; never
  // reactivate bootstrap merely because its active Admin count is zero.
  const claimed = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(20261105, 1) IS NULL AS locked`;

    const previous = await tx.adminBootstrapState.findUnique({ where: { id: 1 } });
    if (previous) {
      if (previous.state === "COMPLETED") return "BOOTSTRAP_DISABLED" as const;
      throw new AdminSeedError(
        "An earlier bootstrap is incomplete. Privileged operator reconciliation is required."
      );
    }

    const existingAdmin = await tx.userProfile.findFirst({
      where: { role: UserRole.ADMIN }
    });
    if (existingAdmin) {
      await tx.adminBootstrapState.create({
        data: {
          id: 1,
          state: "COMPLETED",
          authUserId: existingAdmin.authUserId,
          profileId: existingAdmin.id,
          completedAt: new Date()
        }
      });
      await tx.auditLog.create({
        data: {
          actorUserId: null,
          action: "ADMIN_BOOTSTRAP_EXISTING_ADMIN_RECOGNIZED",
          targetType: "UserProfile",
          targetId: existingAdmin.id,
          metadata: { bootstrap: false }
        }
      });
      return "ALREADY_EXISTS" as const;
    }

    const anyExistingProfile = await tx.userProfile.findFirst({
      select: { id: true }
    });
    if (anyExistingProfile) {
      throw new AdminSeedError(
        "Existing profiles require privileged reconciliation; bootstrap is only for a verified fresh installation."
      );
    }

    const sameEmail = await tx.userProfile.findUnique({ where: { email } });
    if (sameEmail) {
      throw new AdminSeedError("The bootstrap email is already associated with a profile.");
    }

    await tx.adminBootstrapState.create({
      data: { id: 1, state: "CLAIMED" }
    });
    return "CLAIMED" as const;
  });

  if (claimed !== "CLAIMED") return claimed;

  // The claim is deliberately durable. On any failure, do not silently retry:
  // an operator must reconcile the Auth user, profile and audit evidence.
  const admin = getSupabaseAdminClient();
  const displayName = config.displayName?.trim() || "Administrator";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: config.password,
    email_confirm: true,
    user_metadata: { display_name: displayName }
  });
  if (error || !data.user) {
    throw new AdminSeedError(
      "Auth creation failed; bootstrap remains claimed and requires operator review."
    );
  }

  await prisma.$transaction(async (tx) => {
    const profile = await tx.userProfile.create({
      data: {
        authUserId: data.user.id,
        email,
        displayName: displayName.slice(0, 100),
        role: UserRole.ADMIN,
        accountStatus: AccountStatus.ACTIVE
      }
    });

    await tx.auditLog.create({
      data: {
        actorUserId: null,
        action: "ADMIN_SEEDED",
        targetType: "UserProfile",
        targetId: profile.id,
        metadata: { bootstrap: true }
      }
    });

    const completed = await tx.adminBootstrapState.updateMany({
      where: { id: 1, state: "CLAIMED" },
      data: {
        state: "COMPLETED",
        authUserId: data.user.id,
        profileId: profile.id,
        completedAt: new Date()
      }
    });
    if (completed.count !== 1) {
      throw new AdminSeedError("Bootstrap claim changed; manual reconciliation required.");
    }
  });

  return "CREATED";
}
