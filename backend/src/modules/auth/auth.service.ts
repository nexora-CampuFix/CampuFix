import { Prisma, UserRole, AccountStatus, UserProfile } from "@prisma/client";
import { User } from "@supabase/supabase-js";
import { prisma } from "../../config/prisma.js";
import { env } from "../../config/env.js";
import { getSupabaseClient, getSupabaseAdminClient } from "../../config/supabase.js";
import { AppError } from "../../middleware/errorHandler.js";
import { toUserProfileDto, UserProfileDto } from "./auth.dto.js";
import { RegisterInput, LoginInput, ForgotPasswordInput } from "./auth.schema.js";

export interface AuthTokenVerifier {
  verifyToken(token: string): Promise<User>;
}

export const defaultTokenVerifier: AuthTokenVerifier = {
  async verifyToken(token: string): Promise<User> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data?.user) {
      throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
    }
    return data.user;
  }
};

export const defaultAdminTokenVerifier: AuthTokenVerifier = {
  async verifyToken(token: string): Promise<User> {
    const supabaseAdmin = getSupabaseAdminClient();
    const { data, error } = await supabaseAdmin.auth.getUser(token);
    if (error || !data?.user) {
      throw new AppError("Invalid or expired access token", 401, "UNAUTHORIZED");
    }
    return data.user;
  }
};

let activeTokenVerifier: AuthTokenVerifier = defaultTokenVerifier;
let activeAdminTokenVerifier: AuthTokenVerifier = defaultAdminTokenVerifier;
let emailVerificationRequiredOverride: boolean | null = null;

export interface AuthLogoutHandler {
  signOut(accessToken: string): Promise<void>;
}

const defaultLogoutHandler: AuthLogoutHandler = {
  async signOut(accessToken: string): Promise<void> {
    if (env.SUPABASE_SERVICE_ROLE_KEY) {
      const supabaseAdmin = getSupabaseAdminClient();
      const { error } = await supabaseAdmin.auth.admin.signOut(accessToken);
      if (error) {
        throw new AppError("Failed to sign out session", 400, "AUTH_LOGOUT_FAILED");
      }
      return;
    }

    const supabase = getSupabaseClient();
    await supabase.auth.signOut();
  }
};

let activeLogoutHandler: AuthLogoutHandler = defaultLogoutHandler;

export function setTokenVerifier(verifier: AuthTokenVerifier): void {
  activeTokenVerifier = verifier;
}

export function resetTokenVerifier(): void {
  activeTokenVerifier = defaultTokenVerifier;
}

export function setAdminTokenVerifier(verifier: AuthTokenVerifier): void {
  activeAdminTokenVerifier = verifier;
}

export function resetAdminTokenVerifier(): void {
  activeAdminTokenVerifier = defaultAdminTokenVerifier;
}

export function setLogoutHandler(handler: AuthLogoutHandler): void {
  activeLogoutHandler = handler;
}

export function resetLogoutHandler(): void {
  activeLogoutHandler = defaultLogoutHandler;
}

export function setEmailVerificationRequiredOverride(value: boolean | null): void {
  emailVerificationRequiredOverride = value;
}

export function isEmailVerificationRequired(): boolean {
  return emailVerificationRequiredOverride ?? env.EMAIL_VERIFICATION_REQUIRED;
}

export function isAuthUserEmailVerified(authUser: User): boolean {
  return Boolean(authUser.email_confirmed_at || authUser.confirmed_at);
}

export function assertEmailVerificationEligibility(authUser: User): void {
  if (isEmailVerificationRequired() && !isAuthUserEmailVerified(authUser)) {
    throw new AppError(
      "Email address must be verified before accessing this account",
      403,
      "EMAIL_NOT_VERIFIED"
    );
  }
}

export async function verifyAccessToken(token: string): Promise<User> {
  return activeTokenVerifier.verifyToken(token);
}

export async function verifyAdminAccessToken(token: string): Promise<User> {
  return activeAdminTokenVerifier.verifyToken(token);
}

function extractMetadataDisplayName(authUser: User): string {
  const candidates = [
    authUser.user_metadata?.full_name,
    authUser.user_metadata?.name,
    authUser.user_metadata?.display_name
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  return "";
}

/**
 * Ensures a trusted CampuFix UserProfile exists for an authenticated Supabase user.
 * - Never trusts user-editable metadata (`user_metadata`) for application roles.
 * - Never relinks an existing profile's `authUserId` by email; duplicate/ambiguous profiles are rejected.
 * - Any newly provisioned profile from public registration is strictly assigned `STUDENT_STAFF`.
 */
export async function getOrCreateProfileForAuthUser(
  authUser: User,
  displayNameOverride?: string
): Promise<UserProfile> {
  const email = authUser.email?.trim().toLowerCase();
  if (!email) {
    throw new AppError("Authenticated user does not have a valid email address", 400, "INVALID_AUTH_USER");
  }

  // 1. Check by authUserId
  const existingByAuthId = await prisma.userProfile.findUnique({
    where: { authUserId: authUser.id }
  });

  if (existingByAuthId) {
    if (existingByAuthId.email.trim().toLowerCase() !== email) {
      throw new AppError(
        "Authenticated identity conflicts with an existing profile email",
        409,
        "DUPLICATE_PROFILE"
      );
    }
    return existingByAuthId;
  }

  // 2. Check by email — reject duplicate/ambiguous profiles without identity relinking
  const existingByEmail = await prisma.userProfile.findUnique({
    where: { email }
  });

  if (existingByEmail) {
    throw new AppError(
      "An account profile with this email already exists and cannot be relinked",
      409,
      "DUPLICATE_PROFILE"
    );
  }

  // Derive safe display name without trusting metadata for roles
  const metadataName = extractMetadataDisplayName(authUser);

  const derivedDisplayName =
    displayNameOverride?.trim() ||
    metadataName ||
    email.split("@")[0] ||
    "Campus User";

  // 3. Create new profile strictly with STUDENT role (or STAFF if explicitly validated) and ACTIVE status
  return prisma.userProfile.create({
    data: {
      authUserId: authUser.id,
      email,
      displayName: derivedDisplayName.slice(0, 100),
      role: UserRole.STUDENT,
      accountStatus: AccountStatus.ACTIVE
    }
  });
}

export interface RegisterResult {
  profile: UserProfileDto;
  session: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    expiresAt?: number | undefined;
  } | null;
  emailConfirmationRequired: boolean;
}

export async function registerPublicUser(input: RegisterInput): Promise<RegisterResult> {
  // Explicitly reject any attempt to request a privileged role during public signup
  if (
    input.role &&
    input.role !== UserRole.STUDENT &&
    input.role !== UserRole.STAFF
  ) {
    throw new AppError(
      "Public registration cannot specify a privileged role. Only STUDENT or STAFF accounts can be registered publicly.",
      403,
      "FORBIDDEN_ROLE_SELECTION"
    );
  }
  const publicRole: UserRole =
    input.role === UserRole.STAFF ? UserRole.STAFF : UserRole.STUDENT;

  const normalizedEmail = input.email.trim().toLowerCase();
  const displayName =
    input.displayName?.trim() || normalizedEmail.split("@")[0] || "Student/Staff";

  // Check if profile with email already exists in application DB
  const existingProfile = await prisma.userProfile.findUnique({
    where: { email: normalizedEmail }
  });

  if (existingProfile) {
    throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
  }

  const supabase = getSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: normalizedEmail,
    password: input.password,
    options: {
      emailRedirectTo: `${env.APP_BASE_URL.replace(/\/+$/, "")}/verify-email`,
      data: {
        display_name: displayName
      }
    }
  });

  if (error) {
    if (error.message.toLowerCase().includes("already registered")) {
      throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
    }
    const isEmailRateLimit =
      error.message.toLowerCase().includes("rate limit") ||
      error.message.toLowerCase().includes("email") ||
      error.status === 429;

    if (
      isEmailRateLimit &&
      env.SUPABASE_SERVICE_ROLE_KEY &&
      !isEmailVerificationRequired()
    ) {
      const supabaseAdmin = getSupabaseAdminClient();
      const { data: adminData, error: adminError } =
        await supabaseAdmin.auth.admin.createUser({
          email: normalizedEmail,
          password: input.password,
          email_confirm: true,
          user_metadata: {
            display_name: displayName
          }
        });

      if (adminError || !adminData.user) {
        if (adminError?.message.toLowerCase().includes("already")) {
          throw new AppError(
            "An account with this email already exists",
            409,
            "EMAIL_ALREADY_EXISTS"
          );
        }
        throw new AppError(
          adminError?.message || error.message,
          400,
          "AUTH_SIGNUP_FAILED"
        );
      }

      const createdProfile = await getOrCreateProfileForAuthUser(
        adminData.user,
        displayName
      );
      const profile =
        publicRole !== createdProfile.role
          ? await prisma.userProfile.update({
              where: { id: createdProfile.id },
              data: { role: publicRole }
            })
          : createdProfile;

      // Sign in immediately to return a live session
      const { data: signInData } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: input.password
      });

      return {
        profile: toUserProfileDto(profile),
        session: signInData.session
          ? {
              accessToken: signInData.session.access_token,
              refreshToken: signInData.session.refresh_token,
              expiresIn: signInData.session.expires_in,
              expiresAt: signInData.session.expires_at
            }
          : null,
        emailConfirmationRequired: false
      };
    }

    throw new AppError(error.message, 400, "AUTH_SIGNUP_FAILED");
  }

  if (!data.user) {
    throw new AppError("Registration failed to return a user record", 500, "AUTH_SIGNUP_FAILED");
  }

  // Supabase returns an obfuscated user with empty identities if email already exists and confirm email is enabled
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    throw new AppError("An account with this email already exists", 409, "EMAIL_ALREADY_EXISTS");
  }

  const createdProfile = await getOrCreateProfileForAuthUser(data.user, displayName);
  const profile =
    publicRole !== createdProfile.role
      ? await prisma.userProfile.update({
          where: { id: createdProfile.id },
          data: { role: publicRole }
        })
      : createdProfile;

  let sessionData = data.session;

  // When email verification is not required (deferred; see EMAIL_VERIFICATION_REQUIRED) and no session was returned, confirm and sign in if admin client is configured
  if (
    !sessionData &&
    env.SUPABASE_SERVICE_ROLE_KEY &&
    !isEmailVerificationRequired()
  ) {
    try {
      const supabaseAdmin = getSupabaseAdminClient();
      await supabaseAdmin.auth.admin.updateUserById(data.user.id, {
        email_confirm: true
      });
      const { data: signInData } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: input.password
      });
      if (signInData.session) {
        sessionData = signInData.session;
      }
    } catch {
      // Fallback to unconfirmed state if admin confirmation is unavailable
    }
  }

  return {
    profile: toUserProfileDto(profile),
    session: sessionData
      ? {
          accessToken: sessionData.access_token,
          refreshToken: sessionData.refresh_token,
          expiresIn: sessionData.expires_in,
          expiresAt: sessionData.expires_at
        }
      : null,
    emailConfirmationRequired: !sessionData
  };
}

export interface LoginResult {
  profile: UserProfileDto;
  session: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
    expiresAt?: number | undefined;
  };
}

export async function loginUser(input: LoginInput): Promise<LoginResult> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const supabase = getSupabaseClient();

  const { data, error } = await supabase.auth.signInWithPassword({
    email: normalizedEmail,
    password: input.password
  });

  if (error || !data.user || !data.session) {
    throw new AppError(
      error?.message || "Invalid email or password",
      401,
      "INVALID_CREDENTIALS"
    );
  }

  assertEmailVerificationEligibility(data.user);

  const profile = await getOrCreateProfileForAuthUser(data.user);

  if (profile.accountStatus === AccountStatus.SUSPENDED) {
    throw new AppError(
      "Your account has been suspended. Please contact an administrator.",
      403,
      "ACCOUNT_SUSPENDED"
    );
  }

  return {
    profile: toUserProfileDto(profile),
    session: {
      accessToken: data.session.access_token,
      refreshToken: data.session.refresh_token,
      expiresIn: data.session.expires_in,
      expiresAt: data.session.expires_at
    }
  };
}

export interface GoogleSyncResult {
  profile: UserProfileDto;
  user: UserProfileDto;
}

/**
 * Verifies a Supabase OAuth access token via the Admin client and upserts the
 * corresponding CampuFix UserProfile without overwriting existing roles.
 */
export async function syncGoogleOAuthUser(accessToken: string): Promise<GoogleSyncResult> {
  const authUser = await verifyAdminAccessToken(accessToken);

  const email = authUser.email?.trim().toLowerCase();
  if (!email) {
    throw new AppError(
      "Authenticated user does not have a valid email address",
      401,
      "UNAUTHORIZED"
    );
  }

  const metadataName = extractMetadataDisplayName(authUser);
  const derivedDisplayName = (
    metadataName ||
    email.split("@")[0] ||
    "Campus User"
  ).slice(0, 100);

  let profile: UserProfile | null = await prisma.userProfile.findUnique({
    where: { authUserId: authUser.id }
  });

  if (profile) {
    if (profile.email.trim().toLowerCase() !== email) {
      throw new AppError(
        "Authenticated identity conflicts with an existing profile email",
        409,
        "DUPLICATE_PROFILE"
      );
    }

    if (profile.accountStatus === AccountStatus.SUSPENDED) {
      throw new AppError(
        "Your account has been suspended. Please contact an administrator.",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }

    const nextDisplayName = metadataName
      ? metadataName.slice(0, 100)
      : !profile.displayName.trim()
      ? derivedDisplayName
      : null;

    if (nextDisplayName && nextDisplayName !== profile.displayName) {
      profile = await prisma.userProfile.update({
        where: { id: profile.id },
        data: { displayName: nextDisplayName }
      });
    }

    const dto = toUserProfileDto(profile);
    return { profile: dto, user: dto };
  }

  // Reject duplicate/ambiguous profiles without silent identity relinking
  const existingByEmail = await prisma.userProfile.findUnique({
    where: { email }
  });

  if (existingByEmail) {
    throw new AppError(
      "An account profile with this email already exists and cannot be relinked",
      409,
      "DUPLICATE_PROFILE"
    );
  }

  try {
    profile = await prisma.userProfile.create({
      data: {
        authUserId: authUser.id,
        email,
        displayName: derivedDisplayName,
        role: UserRole.STUDENT,
        accountStatus: AccountStatus.ACTIVE
      }
    });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const concurrent = await prisma.userProfile.findUnique({
        where: { authUserId: authUser.id }
      });
      if (concurrent && concurrent.email.trim().toLowerCase() === email) {
        if (concurrent.accountStatus === AccountStatus.SUSPENDED) {
          throw new AppError(
            "Your account has been suspended. Please contact an administrator.",
            403,
            "ACCOUNT_SUSPENDED"
          );
        }
        profile = concurrent;
      } else {
        throw new AppError(
          "An account profile with this email already exists and cannot be relinked",
          409,
          "DUPLICATE_PROFILE"
        );
      }
    } else {
      throw err;
    }
  }

  const dto = toUserProfileDto(profile);
  return { profile: dto, user: dto };
}

/**
 * Signs out the current authenticated session without relinking or mutating profile identity.
 */
export async function logoutUser(accessToken: string): Promise<void> {
  await activeLogoutHandler.signOut(accessToken);
}

/**
 * Starts Supabase-managed password recovery. Always resolves without revealing
 * whether the email belongs to an account (prevents account enumeration).
 * The recovery email is sent by Supabase Auth using its configured SMTP.
 */
export async function requestPasswordRecovery(input: ForgotPasswordInput): Promise<void> {
  const email = input.email.trim().toLowerCase();
  try {
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${env.APP_BASE_URL.replace(/\/+$/, "")}/reset-password`
    });
    if (error) {
      console.error("Password recovery request failed:", error.status ?? "unknown");
    }
  } catch {
    // Intentionally swallowed: the response must be identical regardless of outcome.
  }
}
