import nodemailer from "nodemailer";
import { env } from "../../config/env.js";

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

export interface MailTransport {
  send(message: MailMessage): Promise<void>;
}

export function isSmtpConfigured(): boolean {
  return Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASSWORD);
}

const smtpTransport: MailTransport = {
  async send(message: MailMessage): Promise<void> {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD }
    });
    await transporter.sendMail({
      from: env.SMTP_FROM || env.SMTP_USER,
      to: message.to,
      subject: message.subject,
      text: message.text
    });
  }
};

let overrideTransport: MailTransport | null = null;

/** Test hook: replace the SMTP transport. */
export function setMailTransport(transport: MailTransport | null): void {
  overrideTransport = transport;
}

/**
 * Sends an email through the configured free SMTP provider.
 * Returns false (never throws) when SMTP is not configured or delivery fails,
 * so callers can degrade gracefully.
 */
export async function sendEmail(message: MailMessage): Promise<boolean> {
  const transport = overrideTransport ?? (isSmtpConfigured() ? smtpTransport : null);
  if (!transport) {
    return false;
  }
  try {
    await transport.send(message);
    return true;
  } catch (err) {
    console.error("Email delivery failed:", err instanceof Error ? err.message : "unknown error");
    return false;
  }
}

