import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z
      .string()
      .default("5000")
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().positive()),
    CORS_ORIGIN: z.string().default("http://localhost:5173"),
    DATABASE_URL: z.string().optional(),
    DIRECT_URL: z.string().optional(),
    SUPABASE_URL: z.string().optional(),
    SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
    SUPABASE_ANON_KEY: z.string().optional(),
    SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
    SUPABASE_STORAGE_BUCKET: z.string().trim().min(1).default("request-attachments"),
    ADMIN_SEED_SECRET: z.string().optional(),
    ADMIN_SEED_EMAIL: z.string().optional(),
    ADMIN_SEED_PASSWORD: z.string().optional(),
    ADMIN_SEED_DISPLAY_NAME: z.string().optional(),
    // Email (free SMTP, optional). When unset, invitation emails are not sent.
    SMTP_HOST: z.string().optional(),
    SMTP_PORT: z
      .string()
      .default("587")
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().positive()),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    SMTP_FROM: z.string().optional(),
    // Frontend base URL used to build invitation / recovery links
    APP_BASE_URL: z.string().default("http://localhost:5173"),
    INVITATION_TTL_HOURS: z
      .string()
      .default("72")
      .transform((val) => parseInt(val, 10))
      .pipe(z.number().positive()),
    // When true, public signups must verify email before getting a session
    EMAIL_VERIFICATION_REQUIRED: z
      .string()
      .default("false")
      .transform((val) => val.toLowerCase() === "true")
  })
  .superRefine((data, ctx) => {
    const origins = data.CORS_ORIGIN.split(",")
      .map((o) => o.trim())
      .filter(Boolean);

    if (origins.length === 0 || origins.includes("*")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["CORS_ORIGIN"],
        message: "CORS_ORIGIN must be an explicit origin allowlist and cannot contain '*'"
      });
    }

    if (data.NODE_ENV === "production") {
      if (!data.DATABASE_URL?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["DATABASE_URL"],
          message: "DATABASE_URL is required in production"
        });
      }
      if (!data.SUPABASE_URL?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["SUPABASE_URL"],
          message: "SUPABASE_URL is required in production"
        });
      }
      if (!data.SUPABASE_ANON_KEY?.trim() && !data.SUPABASE_PUBLISHABLE_KEY?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["SUPABASE_ANON_KEY"],
          message: "SUPABASE_ANON_KEY or SUPABASE_PUBLISHABLE_KEY is required in production"
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    throw new Error("Invalid environment configuration");
  }
  return parsed.data;
}

export function parseCorsAllowlist(corsOrigin: string): string[] {
  return corsOrigin
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter((origin) => origin.length > 0 && origin !== "*");
}

export const env = parseEnv(process.env);

