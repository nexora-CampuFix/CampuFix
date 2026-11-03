import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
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
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.format());
  throw new Error("Invalid environment configuration");
}

export const env = parsed.data;

