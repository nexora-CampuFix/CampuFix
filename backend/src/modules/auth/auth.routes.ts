import { Router } from "express";
import { publicInvitationsRouter } from "../invitations/invitation.routes.js";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  handleRegister,
  handleLogin,
  handleGetMe,
  handleForgotPassword
} from "./auth.controller.js";

export const authRouter = Router();

authRouter.post("/register", handleRegister);
authRouter.post("/login", handleLogin);
authRouter.post("/forgot-password", handleForgotPassword);
authRouter.use("/invitations", publicInvitationsRouter);
authRouter.get("/me", authenticate, handleGetMe);

export const usersRouter = Router();

usersRouter.get("/me", authenticate, handleGetMe);

