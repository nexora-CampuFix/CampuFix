import { Request, Response, NextFunction } from "express";
import { AccountStatus, UserProfile } from "@prisma/client";
import { User } from "@supabase/supabase-js";
import { AppError } from "./errorHandler.js";
import {
  verifyAccessToken,
  assertEmailVerificationEligibility,
  getOrCreateProfileForAuthUser
} from "../modules/auth/auth.service.js";

declare global {
  namespace Express {
    interface Request {
      authUser?: User;
      userProfile?: UserProfile;
      accessToken?: string;
    }
  }
}

export function extractBearerToken(authHeader?: string): string | null {
  if (!authHeader) {
    return null;
  }

  const parts = authHeader.trim().split(/\s+/);
  const scheme = parts[0];
  const token = parts[1];
  if (parts.length !== 2 || !scheme || scheme.toLowerCase() !== "bearer" || !token) {
    return null;
  }

  return token;
}

export async function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const token = extractBearerToken(req.headers.authorization);

    if (!token) {
      throw new AppError(
        "Missing or malformed Authorization Bearer header",
        401,
        "UNAUTHORIZED"
      );
    }

    const authUser = await verifyAccessToken(token);
    assertEmailVerificationEligibility(authUser);
    const profile = await getOrCreateProfileForAuthUser(authUser);

    if (profile.accountStatus === AccountStatus.SUSPENDED) {
      throw new AppError(
        "Your account has been suspended",
        403,
        "ACCOUNT_SUSPENDED"
      );
    }

    req.accessToken = token;
    req.authUser = authUser;
    req.userProfile = profile;

    next();
  } catch (err) {
    next(err);
  }
}
