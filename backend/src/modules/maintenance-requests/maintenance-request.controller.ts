import { Request, Response, NextFunction } from "express";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import {
  assertAdminWorkflowAccess,
  assertCanCreateRequest
} from "./maintenance-request.auth.js";
import {
  approveMaintenanceRequestSchema,
  assignTechnicianSchema,
  cancelMaintenanceRequestSchema,
  closeMaintenanceRequestSchema,
  createMaintenanceRequestSchema,
  listRequestsQuerySchema,
  reassignTechnicianSchema,
  rejectMaintenanceRequestSchema,
  requestIdParamSchema,
  resolveMaintenanceRequestSchema,
  reviewMaintenanceRequestSchema,
  startMaintenanceWorkSchema,
  updateRequestPrioritySchema
} from "./maintenance-request.schema.js";
import {
  approveMaintenanceRequest,
  assertAssignedTechnicianForRequest,
  assignTechnicianToRequest,
  cancelMaintenanceRequest,
  closeMaintenanceRequest,
  createMaintenanceRequest,
  getAccessibleRequestAssignmentHistory,
  getAccessibleRequestById,
  getAccessibleRequestStatusHistory,
  listAccessibleRequests,
  reassignTechnicianForRequest,
  rejectMaintenanceRequest,
  resolveMaintenanceRequest,
  reviewMaintenanceRequest,
  startMaintenanceWork,
  updateMaintenanceRequestPriority
} from "./maintenance-request.service.js";

export async function handleCreateRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    assertCanCreateRequest(actor);
    const input = createMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await createMaintenanceRequest(actor, input);

    res.status(201).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleCancelRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    const input = cancelMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await cancelMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleReviewRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = reviewMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await reviewMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleApproveRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = approveMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await approveMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleRejectRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = rejectMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await rejectMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleUpdateRequestPriority(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = updateRequestPrioritySchema.parse(req.body ?? {});
    const requestDto = await updateMaintenanceRequestPriority(
      actor,
      requestId,
      input
    );

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleAssignTechnician(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = assignTechnicianSchema.parse(req.body ?? {});
    const requestDto = await assignTechnicianToRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleReassignTechnician(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = reassignTechnicianSchema.parse(req.body ?? {});
    const requestDto = await reassignTechnicianForRequest(
      actor,
      requestId,
      input
    );

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleStartWork(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    await assertAssignedTechnicianForRequest(actor, requestId);
    const input = startMaintenanceWorkSchema.parse(req.body ?? {});
    const requestDto = await startMaintenanceWork(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleResolveRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    await assertAssignedTechnicianForRequest(actor, requestId);
    const input = resolveMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await resolveMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleCloseRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    assertAdminWorkflowAccess(actor);
    const input = closeMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await closeMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleListRequests(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const query = listRequestsQuerySchema.parse(req.query);
    const result = await listAccessibleRequests(actor, query);

    res.status(200).json({
      data: {
        requests: result.requests
      },
      meta: result.meta
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetRequestById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    const requestDto = await getAccessibleRequestById(actor, requestId);

    res.status(200).json({
      data: {
        request: requestDto
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetRequestStatusHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    const statusHistory = await getAccessibleRequestStatusHistory(actor, requestId);

    res.status(200).json({
      data: {
        statusHistory
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function handleGetRequestAssignmentHistory(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    const assignmentHistory = await getAccessibleRequestAssignmentHistory(
      actor,
      requestId
    );

    res.status(200).json({
      data: {
        assignmentHistory
      }
    });
  } catch (err) {
    next(err);
  }
}

