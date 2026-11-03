import { z } from "zod";
import { RequestPriority, RequestStatus } from "@prisma/client";

export const requestIdParamSchema = z.object({
  requestId: z.string().uuid("requestId must be a valid UUID")
});

export const listRequestsQuerySchema = z.object({
  status: z.nativeEnum(RequestStatus).optional(),
  priority: z.nativeEnum(RequestPriority).optional(),
  campusId: z.string().uuid().optional(),
  categoryId: z.string().uuid().optional(),
  search: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export type ListRequestsQuery = z.infer<typeof listRequestsQuerySchema>;

