import { createHash, randomBytes } from "crypto";
import { AccountStatus, Invitation, InvitationStatus, UserRole } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getSupabaseAdminClient } from "../../config/supabase.js";
import { AppError } from "../../middleware/errorHandler.js";
import { sendEmail, isSmtpConfigured } from "../email/email.service.js";
import { toUserProfileDto, UserProfileDto } from "../auth/auth.dto.js";
import { recordAuditLog } from "../audit/audit.service.js";
import { AcceptInvitationInput, CreateInvitationInput } from "./invitation.schema.js";

export interface InvitationDto {
  id: string;
  email: string;
  role: UserRole;
  status: InvitationStatus;
  expiresAt: string;
  createdAt: string;
}

export interface CreateInvitationResult {
  invitation: InvitationDto;
  emailDelivery: "SENT" | "FAILED" | "NOT_CONFIGURED";
  /** Only present outside production when email could not be sent (manual sharing fallback). */
  inviteUrl?: string;
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function toInvitationDto(inv: Invitation): InvitationDto {
  return {
    id: inv.id,
    email: inv.email,
    role: inv.role,
    status: inv.status,
    expiresAt: inv.expiresAt.toISOString(),
    createdAt: inv.createdAt.toISOString()
  };
}

function buildInviteUrl(token: string): string {
  return `${env.APP_BASE_URL.replace(/\/+$/, "")}/accept-invitation?token=${encodeURIComponent(token)}`;
}

export async function createTechnicianInvitation(
  input: CreateInvitationInput,
  actorId: string
): Promise<CreateInvitationResult> {
  const email = input.email.trim().toLowerCase();

  const existing = await prisma.userProfile.findUnique({ where: { email } });
  if (existing) {
    throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
  }

  // Only one live invitation per email: revoke earlier pending ones.
  await prisma.invitation.updateMany({
    where: { email, status: InvitationStatus.PENDING },
    data: { status: InvitationStatus.REVOKED }
  });

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + env.INVITATION_TTL_HOURS * 60 * 60 * 1000);

  const role = input.role ?? UserRole.TECHNICIAN;
  if (role !== UserRole.TECHNICIAN && role !== UserRole.ADMIN) {
    throw new AppError(
      "Invitations can only assign TECHNICIAN or ADMIN roles",
      400,
      "INVALID_INVITATION_ROLE"
    );
  }

  const invitation = await prisma.invitation.create({
    data: {
      email,
      role,
      tokenHash: hashToken(token), // raw token is never stored
      expiresAt,
      invitedById: actorId
    }
  });

  await recordAuditLog({
    actorUserId: actorId,
    action: "INVITATION_CREATED",
    targetType: "Invitation",
    targetId: invitation.id,
    metadata: { email, role, expiresAt: expiresAt.toISOString() }
  });

  const roleLabel = role === UserRole.ADMIN ? "an administrator" : "a technician";
  const inviteUrl = buildInviteUrl(token);
  const delivered = await sendEmail({
    to: email,
    subject: `You have been invited to CampuFix as ${roleLabel}`,
    text:
      `You have been invited to join CampuFix as ${roleLabel}.\n\n` +
      `Open this link to set your password and activate your account:\n${inviteUrl}\n\n` +
      `The link expires in ${env.INVITATION_TTL_HOURS} hours and can be used once.`
  });

  const emailDelivery = delivered ? "SENT" : isSmtpConfigured() ? "FAILED" : "NOT_CONFIGURED";
  const result: CreateInvitationResult = { invitation: toInvitationDto(invitation), emailDelivery };
  if (!delivered && env.NODE_ENV !== "production") {
    result.inviteUrl = inviteUrl;
  }
  return result;
}

async function findUsableInvitation(token: string): Promise<Invitation> {
  const invitation = await prisma.invitation.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!invitation || invitation.status !== InvitationStatus.PENDING) {
    throw new AppError("Invitation is invalid or has already been used", 400, "INVALID_INVITATION");
  }
  if (invitation.expiresAt.getTime() <= Date.now()) {
    throw new AppError("Invitation has expired", 410, "INVITATION_EXPIRED");
  }
  return invitation;
}

export async function validateInvitationToken(token: string): Promise<{ email: string; role: UserRole }> {
  const invitation = await findUsableInvitation(token);
  return { email: invitation.email, role: invitation.role };
}

export async function acceptInvitation(input: AcceptInvitationInput): Promise<UserProfileDto> {
  const invitation = await findUsableInvitation(input.token);

  // Atomically claim the invitation so a token can only be used once.
  const claimed = await prisma.invitation.updateMany({
    where: { id: invitation.id, status: InvitationStatus.PENDING },
    data: { status: InvitationStatus.ACCEPTED, acceptedAt: new Date() }
  });
  if (claimed.count !== 1) {
    throw new AppError("Invitation is invalid or has already been used", 400, "INVALID_INVITATION");
  }

  const rollback = () =>
    prisma.invitation.update({
      where: { id: invitation.id },
      data: { status: InvitationStatus.PENDING, acceptedAt: null }
    });

  const admin = getSupabaseAdminClient();
  const displayName = input.displayName?.trim() || invitation.email.split("@")[0] || "Technician";

  // The invitee proves email ownership by holding the token, so the email is confirmed.
  const { data, error } = await admin.auth.admin.createUser({
    email: invitation.email,
    password: input.password,
    email_confirm: true,
    user_metadata: { display_name: displayName }
  });

  if (error || !data.user) {
    await rollback();
    if (error?.message.toLowerCase().includes("already")) {
      throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
    }
    throw new AppError(error?.message || "Could not create account", 400, "AUTH_SIGNUP_FAILED");
  }

  try {
    // Role comes from the trusted invitation record, never from client input.
    const profile = await prisma.userProfile.create({
      data: {
        authUserId: data.user.id,
        email: invitation.email,
        displayName: displayName.slice(0, 100),
        role: invitation.role,
        accountStatus: AccountStatus.ACTIVE
      }
    });
    await recordAuditLog({
      actorUserId: profile.id,
      action: "INVITATION_ACCEPTED",
      targetType: "Invitation",
      targetId: invitation.id,
      metadata: { email: invitation.email, role: invitation.role }
    });
    return toUserProfileDto(profile);
  } catch (err) {
    await admin.auth.admin.deleteUser(data.user.id).catch(() => undefined);
    await rollback();
    if (err instanceof AppError) throw err;
    throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
  }
}

