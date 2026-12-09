import { Router } from "express";
import { publicInvitationsRouter } from "../invitations/invitation.routes.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import { authRateLimiter } from "../../middleware/rateLimiter.js";
import { usersRouter } from "../users/user.routes.js";
import {
  handleRegister,
  handleLogin,
  handleLogout,
  handleGetMe,
  handleForgotPassword,
  handleGoogleSync
} from "./auth.controller.js";

export const authRouter = Router();

authRouter.post("/register", authRateLimiter, handleRegister);
authRouter.post("/login", authRateLimiter, handleLogin);
authRouter.post("/google-sync", authRateLimiter, handleGoogleSync);
authRouter.post("/logout", authRateLimiter, authenticate, handleLogout);
authRouter.post("/forgot-password", authRateLimiter, handleForgotPassword);
authRouter.use("/invitations", authRateLimiter, publicInvitationsRouter);
authRouter.get("/me", authenticate, handleGetMe);

export { usersRouter };
