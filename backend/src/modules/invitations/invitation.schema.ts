import { UserRole } from "@prisma/client";
import { z } from "zod";

// Only ADMIN can create invitations, and only for privileged roles (TECHNICIAN or ADMIN).
export const createInvitationSchema = z
  .object({
    email: z.string().trim().email("A valid email address is required"),
    role: z
      .enum([UserRole.TECHNICIAN, UserRole.ADMIN])
      .optional()
      .default(UserRole.TECHNICIAN)
  })
  .strict();

export const acceptInvitationSchema = z
  .object({
    token: z.string().trim().min(20, "Invitation token is required").max(200),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long")
      .max(128, "Password cannot exceed 128 characters"),
    displayName: z.string().trim().min(2).max(100).optional()
  })
  .strict();

export const validateInvitationSchema = z.object({
  token: z.string().trim().min(20).max(200)
});

export type CreateInvitationInput = z.infer<typeof createInvitationSchema>;
export type AcceptInvitationInput = z.infer<typeof acceptInvitationSchema>;

