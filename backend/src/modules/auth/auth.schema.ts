import { z } from "zod";

export const registerSchema = z
  .object({
    email: z.string().trim().email("A valid email address is required"),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters long")
      .max(128, "Password cannot exceed 128 characters"),
    displayName: z
      .string()
      .trim()
      .min(2, "Display name must be at least 2 characters long")
      .max(100, "Display name cannot exceed 100 characters")
      .optional(),
    role: z.string().optional()
  })
  .strict();

export const loginSchema = z
  .object({
    email: z.string().trim().email("A valid email address is required"),
    password: z.string().min(1, "Password is required")
  })
  .strict();

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;


export const forgotPasswordSchema = z
  .object({
    email: z.string().trim().email("A valid email address is required")
  })
  .strict();

export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
