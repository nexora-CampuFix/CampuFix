import { timingSafeEqual } from "crypto";
import { AccountStatus, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { getSupabaseAdminClient } from "../../config/supabase.js";
import { recordAuditLog } from "../audit/audit.service.js";

export interface AdminSeedConfig {
  email?: string | undefined;
  password?: string | undefined;
  displayName?: string | undefined;
  /** ADMIN_SEED_SECRET configured in the trusted backend environment. */
  configuredSecret?: string | undefined;
  /** Secret supplied by the operator on the command line (--confirm). */
  providedSecret?: string | undefined;
}

export type AdminSeedOutcome = "CREATED" | "ALREADY_EXISTS";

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

  const existingAdmin = await prisma.userProfile.findFirst({ where: { role: UserRole.ADMIN } });
  if (existingAdmin) {
    return "ALREADY_EXISTS";
  }

  // Never silently promote an existing non-admin account.
  const sameEmail = await prisma.userProfile.findUnique({ where: { email } });
  if (sameEmail) {
    throw new AdminSeedError(
      "An account with ADMIN_SEED_EMAIL already exists and is not an administrator. Use a different email."
    );
  }

  const admin = getSupabaseAdminClient();
  const displayName = config.displayName?.trim() || "Administrator";
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: config.password,
    email_confirm: true,
    user_metadata: { display_name: displayName }
  });
  if (error || !data.user) {
    throw new AdminSeedError(`Could not create auth user: ${error?.message ?? "unknown error"}`);
  }

  try {
    const profile = await prisma.userProfile.create({
      data: {
        authUserId: data.user.id,
        email,
        displayName: displayName.slice(0, 100),
        role: UserRole.ADMIN,
        accountStatus: AccountStatus.ACTIVE
      }
    });
    await recordAuditLog({
      actorUserId: null,
      action: "ADMIN_SEEDED",
      targetType: "UserProfile",
      targetId: profile.id,
      metadata: { email }
    });
  } catch (err) {
    await admin.auth.admin.deleteUser(data.user.id).catch(() => undefined);
    throw err;
  }
  return "CREATED";
}

