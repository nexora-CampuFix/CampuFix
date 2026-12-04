import { Request, Response, NextFunction } from "express";
import { AppError } from "../../middleware/errorHandler.js";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import { toUserProfileDto } from "./user.dto.js";
import {
  listUsersQuerySchema,
  updateOwnProfileSchema,
  updateUserStatusSchema,
  userIdParamSchema
} from "./user.schema.js";
import {
  getUserByIdForActor,
  listUsers,
  updateOwnProfile,
  updateUserAccountStatus
} from "./user.service.js";

export async function handleGetCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const profile = getAuthenticatedProfile(req);
    res.status(200).json({
      data: {
        user: toUserProfileDto(profile)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateCurrentUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const profile = getAuthenticatedProfile(req);

    // Explicitly block attempts to mutate role or accountStatus on /users/me with 403 FORBIDDEN
    if (
      req.body &&
      typeof req.body === "object" &&
      ("role" in req.body || "accountStatus" in req.body || "account_status" in req.body)
    ) {
      throw new AppError(
        "Users cannot modify their own role or account status",
        403,
        "FORBIDDEN"
      );
    }

    const input = updateOwnProfileSchema.parse(req.body);
    const updated = await updateOwnProfile(profile, input);

    res.status(200).json({
      data: {
        user: updated
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleListUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = listUsersQuerySchema.parse(req.query);
    const result = await listUsers(query);
    res.status(200).json({
      data: {
        users: result.users
      },
      meta: result.meta
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetUserById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { userId } = userIdParamSchema.parse(req.params);
    const user = await getUserByIdForActor(actor, userId);
    res.status(200).json({
      data: {
        user
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateUserStatus(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { userId } = userIdParamSchema.parse(req.params);

    if (req.body && typeof req.body === "object" && "role" in req.body) {
      throw new AppError(
        "Role modification is not permitted through status updates",
        400,
        "VALIDATION_ERROR"
      );
    }

    const input = updateUserStatusSchema.parse(req.body);
    const user = await updateUserAccountStatus(actor, userId, input);
    res.status(200).json({
      data: {
        user
      }
    });
  } catch (err) {
    next(err);
  }
}

