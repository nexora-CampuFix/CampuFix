import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  handleGetRequestAssignmentHistory,
  handleGetRequestById,
  handleGetRequestStatusHistory,
  handleListRequests
} from "./maintenance-request.controller.js";

export const maintenanceRequestsRouter = Router();

maintenanceRequestsRouter.use(authenticate);

maintenanceRequestsRouter.get("/", handleListRequests);
maintenanceRequestsRouter.get("/:requestId", handleGetRequestById);
maintenanceRequestsRouter.get(
  "/:requestId/status-history",
  handleGetRequestStatusHistory
);
maintenanceRequestsRouter.get(
  "/:requestId/assignment-history",
  handleGetRequestAssignmentHistory
);

