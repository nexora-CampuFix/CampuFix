import { z } from "zod";
import { AccountStatus, UserRole } from "@prisma/client";

export const userIdParamSchema = z.object({
  userId: z.string().uuid("userId must be a valid UUID")
});

export const updateOwnProfileSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters")
      .max(100, "Display name must be at most 100 characters")
  })
  .strict();

export type UpdateOwnProfileInput = z.infer<typeof updateOwnProfileSchema>;

export const listUsersQuerySchema = z.object({
  role: z.nativeEnum(UserRole).optional(),
  accountStatus: z.nativeEnum(AccountStatus).optional(),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25)
});

export type ListUsersQuery = z.infer<typeof listUsersQuerySchema>;

export const updateUserStatusSchema = z
  .object({
    accountStatus: z.nativeEnum(AccountStatus)
  })
  .strict();

export type UpdateUserStatusInput = z.infer<typeof updateUserStatusSchema>;

