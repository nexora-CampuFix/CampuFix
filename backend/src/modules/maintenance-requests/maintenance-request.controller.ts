import { Request, Response, NextFunction } from "express";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import {
  cancelMaintenanceRequestSchema,
  createMaintenanceRequestSchema,
  listRequestsQuerySchema,
  requestIdParamSchema
} from "./maintenance-request.schema.js";
import {
  cancelMaintenanceRequest,
  createMaintenanceRequest,
  getAccessibleRequestAssignmentHistory,
  getAccessibleRequestById,
  getAccessibleRequestStatusHistory,
  listAccessibleRequests
} from "./maintenance-request.service.js";

export async function handleCreateRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const input = createMaintenanceRequestSchema.parse(req.body);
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
    const input = cancelMaintenanceRequestSchema.parse(req.body);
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

