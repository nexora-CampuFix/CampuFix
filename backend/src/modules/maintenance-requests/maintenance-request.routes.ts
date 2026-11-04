import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import {
  handleApproveRequest,
  handleAssignTechnician,
  handleCancelRequest,
  handleCloseRequest,
  handleCreateRequest,
  handleGetRequestAssignmentHistory,
  handleGetRequestById,
  handleGetRequestStatusHistory,
  handleListRequests,
  handleReassignTechnician,
  handleRejectRequest,
  handleResolveRequest,
  handleReviewRequest,
  handleStartWork,
  handleUpdateRequestPriority
} from "./maintenance-request.controller.js";

export const maintenanceRequestsRouter = Router();

maintenanceRequestsRouter.use(authenticate);

maintenanceRequestsRouter.post("/", handleCreateRequest);
maintenanceRequestsRouter.get("/", handleListRequests);
maintenanceRequestsRouter.get("/:requestId", handleGetRequestById);
maintenanceRequestsRouter.post("/:requestId/cancel", handleCancelRequest);

// Administrative workflow transitions (ADMIN only)
maintenanceRequestsRouter.post("/:requestId/review", handleReviewRequest);
maintenanceRequestsRouter.post("/:requestId/approve", handleApproveRequest);
maintenanceRequestsRouter.post("/:requestId/reject", handleRejectRequest);
maintenanceRequestsRouter.patch(
  "/:requestId/priority",
  handleUpdateRequestPriority
);
maintenanceRequestsRouter.post("/:requestId/assign", handleAssignTechnician);
maintenanceRequestsRouter.post(
  "/:requestId/reassign",
  handleReassignTechnician
);
maintenanceRequestsRouter.post("/:requestId/close", handleCloseRequest);

// Technician workflow transitions (assigned TECHNICIAN only)
maintenanceRequestsRouter.post("/:requestId/start", handleStartWork);
maintenanceRequestsRouter.post("/:requestId/resolve", handleResolveRequest);

// History endpoints
maintenanceRequestsRouter.get(
  "/:requestId/status-history",
  handleGetRequestStatusHistory
);
maintenanceRequestsRouter.get(
  "/:requestId/assignment-history",
  handleGetRequestAssignmentHistory
);



