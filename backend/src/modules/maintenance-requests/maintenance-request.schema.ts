import { z } from "zod";
import { RequestPriority, RequestStatus } from "@prisma/client";

const optionalNullableUuid = z
  .preprocess(
    (val) => (val === "" || val === undefined ? null : val),
    z.string().uuid("Must be a valid UUID").nullable()
  )
  .optional()
  .transform((val) => val ?? null);

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid("requestId must be a valid UUID")
});

export const REQUEST_SORT_FIELDS = ["createdAt", "priority"] as const;
export const SORT_ORDERS = ["asc", "desc"] as const;

const statusFilterSchema = z
  .preprocess(
    (val) => {
      if (val === undefined) {
        return undefined;
      }
      if (typeof val === "string") {
        return val.split(",").map((part) => part.trim());
      }
      if (Array.isArray(val)) {
        return val.flatMap((item) =>
          typeof item === "string"
            ? item.split(",").map((part) => part.trim())
            : [item]
        );
      }
      return val;
    },
    z
      .array(z.nativeEnum(RequestStatus))
      .min(1)
      .transform((statuses) => Array.from(new Set(statuses)))
      .optional()
  )
  .optional();

export const listRequestsQuerySchema = z.object({
  status: statusFilterSchema,
  priority: z.nativeEnum(RequestPriority).optional(),
  campusId: z.string().uuid("campusId must be a valid UUID").optional(),
  blockId: z.string().uuid("blockId must be a valid UUID").optional(),
  floorId: z.string().uuid("floorId must be a valid UUID").optional(),
  roomId: z.string().uuid("roomId must be a valid UUID").optional(),
  categoryId: z.string().uuid("categoryId must be a valid UUID").optional(),
  requesterId: z.string().uuid("requesterId must be a valid UUID").optional(),
  assignedTechnicianId: z
    .string()
    .uuid("assignedTechnicianId must be a valid UUID")
    .optional(),
  search: z.string().trim().max(200).optional(),
  sortBy: z.enum(REQUEST_SORT_FIELDS).default("createdAt"),
  sortOrder: z.enum(SORT_ORDERS).default("desc"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;

/**
 * Schema for creating a new maintenance request.
 * Note: Requester identity is NEVER accepted from the request body;
 * any unknown properties (such as `requesterId`, `requester`, `status`, `priority`)
 * are stripped by Zod and `requesterId` is derived strictly from the authenticated user.
 */
export const createMaintenanceRequestSchema = z.object({
  title: z
    .string()
    .trim()
    .min(5, "Title must be at least 5 characters")
    .max(120, "Title must not exceed 120 characters"),
  description: z
    .string()
    .trim()
    .min(20, "Description must be at least 20 characters")
    .max(2000, "Description must not exceed 2000 characters"),
  categoryId: z
    .string()
    .uuid("categoryId must be a valid UUID"),
  campusId: z
    .string()
    .uuid("campusId must be a valid UUID"),
  blockId: z
    .string()
    .uuid("blockId must be a valid UUID"),
  floorId: optionalNullableUuid,
  roomId: optionalNullableUuid,
  additionalLocationDetails: z
    .preprocess(
      (val) => (val === "" || val === undefined ? null : val),
      z
        .string()
        .trim()
        .max(500, "Additional location details must not exceed 500 characters")
        .nullable()
    )
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  idempotencyKey: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
});

export type CreateMaintenanceRequestInput = z.infer<
  typeof createMaintenanceRequestSchema
>;

const optionalWorkflowNoteField = z
  .preprocess(
    (val) => (val === "" || val === undefined ? null : val),
    z
      .string()
      .trim()
      .max(500, "Workflow note must not exceed 500 characters")
      .nullable()
  )
  .optional()
  .transform((val) => (val && val.length > 0 ? val : null));

export const cancelMaintenanceRequestSchema = z
  .object({
    note: z
      .preprocess(
        (val) => (val === "" || val === undefined ? null : val),
        z
          .string()
          .trim()
          .max(500, "Cancellation note must not exceed 500 characters")
          .nullable()
      )
      .optional()
      .transform((val) => (val && val.length > 0 ? val : null)),
    confirmed: z
      .boolean({
        error: "confirmed must be a boolean"
      })
      .refine((val) => val === true, {
        message: "Explicit confirmation is required to cancel a maintenance request"
      })
      .optional()
  })
  .optional()
  .default({ note: null });

export type CancelMaintenanceRequestInput = z.infer<
  typeof cancelMaintenanceRequestSchema
>;

export const reviewMaintenanceRequestSchema = z
  .object({
    note: optionalWorkflowNoteField
  })
  .optional()
  .default({ note: null });

export type ReviewMaintenanceRequestInput = z.infer<
  typeof reviewMaintenanceRequestSchema
>;

export const approveMaintenanceRequestSchema = z
  .object({
    note: optionalWorkflowNoteField,
    priority: z.nativeEnum(RequestPriority).optional()
  })
  .optional()
  .default({ note: null });

export type ApproveMaintenanceRequestInput = z.infer<
  typeof approveMaintenanceRequestSchema
>;

export const rejectMaintenanceRequestSchema = z
  .object({
    note: optionalWorkflowNoteField,
    reason: optionalWorkflowNoteField
  })
  .optional()
  .default({ note: null, reason: null });

export type RejectMaintenanceRequestInput = z.infer<
  typeof rejectMaintenanceRequestSchema
>;

export const updateRequestPrioritySchema = z.object({
  priority: z.nativeEnum(RequestPriority)
});

export type UpdateRequestPriorityInput = z.infer<
  typeof updateRequestPrioritySchema
>;

export const assignTechnicianSchema = z.object({
  technicianId: z.string().uuid("technicianId must be a valid UUID"),
  note: optionalWorkflowNoteField
});

export type AssignTechnicianInput = z.infer<typeof assignTechnicianSchema>;

export const reassignTechnicianSchema = z.object({
  technicianId: z.string().uuid("technicianId must be a valid UUID"),
  note: optionalWorkflowNoteField
});

export type ReassignTechnicianInput = z.infer<typeof reassignTechnicianSchema>;

export const startMaintenanceWorkSchema = z
  .object({
    note: optionalWorkflowNoteField
  })
  .optional()
  .default({ note: null });

export type StartMaintenanceWorkInput = z.infer<
  typeof startMaintenanceWorkSchema
>;

export const resolveMaintenanceRequestSchema = z.object({
  resolutionNotes: z
    .string()
    .trim()
    .min(1, "Resolution notes are required")
    .max(2000, "Resolution notes must not exceed 2000 characters"),
  note: optionalWorkflowNoteField
});

export type ResolveMaintenanceRequestInput = z.infer<
  typeof resolveMaintenanceRequestSchema
>;

export const closeMaintenanceRequestSchema = z
  .object({
    note: optionalWorkflowNoteField
  })
  .optional()
  .default({ note: null });

export type CloseMaintenanceRequestInput = z.infer<
  typeof closeMaintenanceRequestSchema
>;



