import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  handleCancelRequest,
  handleCreateRequest,
  handleGetRequestAssignmentHistory,
  handleGetRequestById,
  handleGetRequestStatusHistory,
  handleListRequests
} from "./maintenance-request.controller.js";

export const maintenanceRequestsRouter = Router();

maintenanceRequestsRouter.use(authenticate);

maintenanceRequestsRouter.post("/", handleCreateRequest);
maintenanceRequestsRouter.get("/", handleListRequests);
maintenanceRequestsRouter.get("/:requestId", handleGetRequestById);
maintenanceRequestsRouter.post("/:requestId/cancel", handleCancelRequest);
maintenanceRequestsRouter.get(
  "/:requestId/status-history",
  handleGetRequestStatusHistory
);
maintenanceRequestsRouter.get(
  "/:requestId/assignment-history",
  handleGetRequestAssignmentHistory
);


