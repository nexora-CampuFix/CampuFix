import { Request, Response, NextFunction } from "express";
import { z } from "zod";
import { getAuthenticatedProfile } from "../../middleware/authorize.js";
import {
  assertAdminWorkflowAccess,
  assertCanCancelRequest,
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

import {
  deleteRequestAttachment,
  getRequestAttachmentFile,
  replaceAttachmentSchema,
  replaceRequestAttachment,
  uploadAttachmentsSchema,
  uploadRequestAttachments
} from "./maintenance-request.attachments.js";

const attachmentParamSchema = z.object({
  requestId: z.string().uuid("requestId must be a valid UUID"),
  attachmentId: z.string().uuid("attachmentId must be a valid UUID")
});

export async function handleUploadAttachments(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId } = requestIdParamSchema.parse(req.params);
    const { files } = uploadAttachmentsSchema.parse(req.body ?? {});
    const attachments = await uploadRequestAttachments(actor, requestId, files);
    res.status(201).json({ data: { attachments } });
  } catch (err) {
    next(err);
  }
}

export async function handleReplaceAttachment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId, attachmentId } = attachmentParamSchema.parse(req.params);
    const body =
      req.body && typeof req.body === "object" && "file" in req.body
        ? (req.body as { file: unknown }).file
        : req.body ?? {};
    const file = replaceAttachmentSchema.parse(body);
    const attachment = await replaceRequestAttachment(actor, requestId, attachmentId, file);
    res.status(200).json({ data: { attachment } });
  } catch (err) {
    next(err);
  }
}

function buildInlineContentDisposition(originalName: string): string {
  const cleaned =
    originalName.replace(/[\r\n\x00-\x1f\x7f]/g, "").trim() || "attachment";
  const asciiFallback =
    cleaned.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_") || "attachment";
  const encodedUtf8 = encodeURIComponent(cleaned).replace(
    /['()*]/g,
    (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return `inline; filename="${asciiFallback}"; filename*=UTF-8''${encodedUtf8}`;
}

export async function handleGetAttachment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId, attachmentId } = attachmentParamSchema.parse(req.params);
    const file = await getRequestAttachmentFile(actor, requestId, attachmentId);
    res.setHeader("Content-Type", file.mimeType);
    res.setHeader("Content-Disposition", buildInlineContentDisposition(file.originalName));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.status(200).send(file.buffer);
  } catch (err) {
    next(err);
  }
}

export async function handleDeleteAttachment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    const { requestId, attachmentId } = attachmentParamSchema.parse(req.params);
    await deleteRequestAttachment(actor, requestId, attachmentId);
    res.status(200).json({ data: { deleted: true } });
  } catch (err) {
    next(err);
  }
}

export async function handleCreateRequest(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const actor = getAuthenticatedProfile(req);
    assertCanCreateRequest(actor);
    const headerIdempotencyKey = req.header("Idempotency-Key")?.trim();
    const rawBody =
      req.body && typeof req.body === "object"
        ? {
            ...(req.body as Record<string, unknown>),
            ...(headerIdempotencyKey && !("idempotencyKey" in req.body)
              ? { idempotencyKey: headerIdempotencyKey }
              : {})
          }
        : {};
    const input = createMaintenanceRequestSchema.parse(rawBody);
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
    assertCanCancelRequest(actor);
    const input = cancelMaintenanceRequestSchema.parse(req.body ?? {});
    const requestDto = await cancelMaintenanceRequest(actor, requestId, input);

    res.status(200).json({
      data: {
        request: requestDto,
        message: `Maintenance request ${requestDto.requestNumber} has been cancelled.`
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

