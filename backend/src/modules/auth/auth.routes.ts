import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  handleRegister,
  handleLogin,
  handleGetMe
} from "./auth.controller.js";

export const authRouter = Router();

authRouter.post("/register", handleRegister);
authRouter.post("/login", handleLogin);
authRouter.get("/me", authenticate, handleGetMe);

export const usersRouter = Router();

usersRouter.get("/me", authenticate, handleGetMe);

