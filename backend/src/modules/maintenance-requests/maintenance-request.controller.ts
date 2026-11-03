import { Request, Response, NextFunction } from "express";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import {
  listRequestsQuerySchema,
  requestIdParamSchema
} from "./maintenance-request.schema.js";
import {
  getAccessibleRequestAssignmentHistory,
  getAccessibleRequestById,
  getAccessibleRequestStatusHistory,
  listAccessibleRequests
} from "./maintenance-request.service.js";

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

