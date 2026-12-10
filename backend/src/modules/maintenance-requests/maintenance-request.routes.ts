import express, { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requestsRateLimiter } from "../../middleware/rateLimiter.js";
import {
  handleApproveRequest,
  handleAssignTechnician,
  handleCancelRequest,
  handleCloseRequest,
  handleCreateRequest,
  handleDeleteAttachment,
  handleGetAttachment,
  handleGetRequestAssignmentHistory,
  handleGetRequestById,
  handleGetRequestStatusHistory,
  handleListRequests,
  handleReassignTechnician,
  handleRejectRequest,
  handleReplaceAttachment,
  handleResolveRequest,
  handleReviewRequest,
  handleStartWork,
  handleUpdateRequestPriority,
  handleUploadAttachments
} from "./maintenance-request.controller.js";

export const maintenanceRequestsRouter = Router();

maintenanceRequestsRouter.use(authenticate);
maintenanceRequestsRouter.use(requestsRateLimiter);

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

// Attachments (0-5 images, <= 5 MB each, private access, lifecycle-locked mutations)
maintenanceRequestsRouter.post(
  "/:requestId/attachments",
  express.json({ limit: "35mb" }),
  handleUploadAttachments
);
maintenanceRequestsRouter.get(
  "/:requestId/attachments/:attachmentId",
  handleGetAttachment
);
maintenanceRequestsRouter.put(
  "/:requestId/attachments/:attachmentId",
  express.json({ limit: "10mb" }),
  handleReplaceAttachment
);
maintenanceRequestsRouter.delete(
  "/:requestId/attachments/:attachmentId",
  handleDeleteAttachment
);

// History endpoints
maintenanceRequestsRouter.get(
  "/:requestId/status-history",
  handleGetRequestStatusHistory
);
maintenanceRequestsRouter.get(
  "/:requestId/assignment-history",
  handleGetRequestAssignmentHistory
);



