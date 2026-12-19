import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/authorize.js";
import { handleGetAdminReports } from "./admin-reports.controller.js";

export const adminReportsRouter = Router();

adminReportsRouter.get("/", authenticate, requireAdmin, handleGetAdminReports);
