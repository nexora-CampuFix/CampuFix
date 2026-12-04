import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/authorize.js";
import { handleListAuditLogs } from "./audit.controller.js";

export const adminAuditRouter = Router();

adminAuditRouter.get("/", authenticate, requireAdmin, handleListAuditLogs);

