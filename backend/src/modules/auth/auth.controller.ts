import { Request, Response, NextFunction } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import { extractBearerToken } from "../../middleware/auth.middleware.js";
import { registerSchema, loginSchema, forgotPasswordSchema } from "./auth.schema.js";
import {
  registerPublicUser,
  loginUser,
  logoutUser,
  requestPasswordRecovery,
  syncGoogleOAuthUser
} from "./auth.service.js";
import { toUserProfileDto } from "./auth.dto.js";

export async function handleRegister(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Reject privileged role attempts before schema validation even if extra fields exist
    if (
      req.body &&
      typeof req.body === "object" &&
      "role" in req.body &&
      req.body.role !== undefined &&
      req.body.role !== "STUDENT" &&
      req.body.role !== "STAFF"
    ) {
      throw new AppError(
        "Public registration cannot specify a privileged role. Only STUDENT or STAFF accounts can be registered publicly.",
        403,
        "FORBIDDEN_ROLE_SELECTION"
      );
    }

    const input = registerSchema.parse(req.body);
    const result = await registerPublicUser(input);

    res.status(201).json({
      data: result
    });
  } catch (err) {
    next(err);
  }
}

export async function handleLogin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = loginSchema.parse(req.body);
    const result = await loginUser(input);

    res.status(200).json({
      data: result
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetMe(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.userProfile) {
      throw new AppError("Authenticated user profile not found", 401, "UNAUTHORIZED");
    }

    res.status(200).json({
      data: {
        user: toUserProfileDto(req.userProfile)
      }
    });
  } catch (err) {
    next(err);
  }
}


export async function handleLogout(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.accessToken) {
      throw new AppError("Authentication required", 401, "UNAUTHORIZED");
    }

    await logoutUser(req.accessToken);
    res.status(200).json({
      data: {
        message: "Logged out successfully"
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGoogleSync(
  req: Request,
  res: Response,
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

    const result = await syncGoogleOAuthUser(token);
    res.status(200).json({
      data: result
    });
  } catch (err) {
    next(err);
  }
}

export async function handleForgotPassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = forgotPasswordSchema.parse(req.body);
    await requestPasswordRecovery(input);
    res.status(200).json({
      data: {
        message: "If an account exists for that email, a password reset link has been sent."
      }
    });
  } catch (err) {
    next(err);
  }
}