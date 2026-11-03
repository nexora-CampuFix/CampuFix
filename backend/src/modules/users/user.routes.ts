import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/authorize.js";
import {
  handleGetCurrentUser,
  handleUpdateCurrentUser,
  handleListUsers,
  handleGetUserById,
  handleUpdateUserStatus
} from "./user.controller.js";

export const usersRouter = Router();

usersRouter.get("/me", authenticate, handleGetCurrentUser);
usersRouter.patch("/me", authenticate, handleUpdateCurrentUser);

// Admin-only user listing
usersRouter.get("/", authenticate, requireAdmin, handleListUsers);

// Own-account or Admin user retrieval
usersRouter.get("/:userId", authenticate, handleGetUserById);

// Admin-only account suspension / activation
usersRouter.patch("/:userId/status", authenticate, requireAdmin, handleUpdateUserStatus);

