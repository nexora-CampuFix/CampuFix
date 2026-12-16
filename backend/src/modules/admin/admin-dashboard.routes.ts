import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAdmin } from "../../middleware/authorize.js";
import { handleGetAdminDashboardOverview } from "./admin-dashboard.controller.js";

export const adminDashboardRouter = Router();

adminDashboardRouter.get(
  "/overview",
  authenticate,
  requireAdmin,
  handleGetAdminDashboardOverview
);
