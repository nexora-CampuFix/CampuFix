import { z } from "zod";

export const listAuditLogsQuerySchema = z.object({
  action: z.string().trim().min(1).max(100).optional(),
  targetType: z.string().trim().min(1).max(100).optional(),
  targetId: z.string().trim().min(1).max(100).optional(),
  actorUserId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export type ListAuditLogsQuery = z.infer<typeof listAuditLogsQuerySchema>;

