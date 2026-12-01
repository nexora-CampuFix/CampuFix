import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { UserProfile } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  assertRequestOwnership,
  assertRequestReadAccess
} from "./maintenance-request.auth.js";

export const MAX_ATTACHMENTS_PER_REQUEST = 5;
export const MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp"
]);

export const uploadAttachmentsSchema = z.object({
  files: z
    .array(
      z.object({
        fileName: z.string().trim().min(1, "fileName is required").max(255),
        mimeType: z.string().trim().min(1, "mimeType is required"),
        contentBase64: z.string().min(1, "contentBase64 is required")
      })
    )
    .min(1, "At least one file is required")
    .max(
      MAX_ATTACHMENTS_PER_REQUEST,
      `At most ${MAX_ATTACHMENTS_PER_REQUEST} attachments are allowed per request`
    )
});

export interface AttachmentDto {
  id: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
  url: string;
}

export interface AttachmentStorage {
  save(storageKey: string, buffer: Buffer): Promise<void>;
  read(storageKey: string): Promise<Buffer>;
  delete(storageKey: string): Promise<void>;
}

const DEFAULT_STORAGE_DIR = path.resolve(process.cwd(), "storage", "attachments");

export const localPrivateAttachmentStorage: AttachmentStorage = {
  async save(storageKey: string, buffer: Buffer): Promise<void> {
    await fs.mkdir(DEFAULT_STORAGE_DIR, { recursive: true });
    const targetPath = path.join(DEFAULT_STORAGE_DIR, path.basename(storageKey));
    await fs.writeFile(targetPath, buffer);
  },
  async read(storageKey: string): Promise<Buffer> {
    const targetPath = path.join(DEFAULT_STORAGE_DIR, path.basename(storageKey));
    return fs.readFile(targetPath);
  },
  async delete(storageKey: string): Promise<void> {
    const targetPath = path.join(DEFAULT_STORAGE_DIR, path.basename(storageKey));
    await fs.unlink(targetPath).catch(() => undefined);
  }
};

let activeAttachmentStorage: AttachmentStorage = localPrivateAttachmentStorage;

export function setAttachmentStorage(storage: AttachmentStorage): void {
  activeAttachmentStorage = storage;
}

export function resetAttachmentStorage(): void {
  activeAttachmentStorage = localPrivateAttachmentStorage;
}

/**
 * Verifies actual image file content using magic bytes (not just filename or declared MIME).
 * Returns the canonical MIME type or throws 400 INVALID_ATTACHMENT_CONTENT.
 */
export function detectVerifiedImageMime(buffer: Buffer): "image/jpeg" | "image/png" | "image/webp" {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  throw new AppError(
    "Attachment content is not a valid JPG, JPEG, PNG, or WEBP image",
    400,
    "INVALID_ATTACHMENT_CONTENT"
  );
}

export function toAttachmentDto(
  requestId: string,
  row: {
    id: string;
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    createdAt: Date;
  }
): AttachmentDto {
  return {
    id: row.id,
    originalName: row.originalName,
    mimeType: row.mimeType,
    sizeBytes: row.sizeBytes,
    createdAt: row.createdAt.toISOString(),
    url: `/api/v1/requests/${requestId}/attachments/${row.id}`
  };
}

export async function uploadRequestAttachments(
  actor: UserProfile,
  requestId: string,
  files: z.infer<typeof uploadAttachmentsSchema>["files"]
): Promise<AttachmentDto[]> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, requesterId: true, assignedTechnicianId: true }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  assertRequestOwnership(actor, target, { allowAdmin: false });

  const existingCount = await prisma.requestAttachment.count({
    where: { requestId }
  });

  if (existingCount + files.length > MAX_ATTACHMENTS_PER_REQUEST) {
    throw new AppError(
      `A maintenance request can have at most ${MAX_ATTACHMENTS_PER_REQUEST} attachments`,
      400,
      "ATTACHMENT_LIMIT_EXCEEDED"
    );
  }

  const prepared: Array<{
    originalName: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
    buffer: Buffer;
  }> = [];

  for (const file of files) {
    const normalizedDeclared = file.mimeType.toLowerCase();
    if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedDeclared)) {
      throw new AppError(
        "Unsupported image type. Allowed formats: JPG, JPEG, PNG, WEBP",
        400,
        "INVALID_ATTACHMENT_TYPE"
      );
    }

    const base64Payload = file.contentBase64.includes(",")
      ? file.contentBase64.split(",").pop() ?? ""
      : file.contentBase64;
    const buffer = Buffer.from(base64Payload, "base64");

    if (buffer.length === 0) {
      throw new AppError("Attachment file is empty", 400, "INVALID_ATTACHMENT_CONTENT");
    }

    if (buffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new AppError(
        "Attachment exceeds the 5 MB per-file size limit",
        400,
        "ATTACHMENT_TOO_LARGE"
      );
    }

    const verifiedMime = detectVerifiedImageMime(buffer);
    const ext = verifiedMime === "image/png" ? "png" : verifiedMime === "image/webp" ? "webp" : "jpg";
    const storageKey = `${requestId}_${randomUUID()}.${ext}`;

    prepared.push({
      originalName: path.basename(file.fileName).slice(0, 255),
      mimeType: verifiedMime,
      sizeBytes: buffer.length,
      storageKey,
      buffer
    });
  }

  const writtenKeys: string[] = [];
  try {
    for (const item of prepared) {
      await activeAttachmentStorage.save(item.storageKey, item.buffer);
      writtenKeys.push(item.storageKey);
    }

    const created = await prisma.$transaction(
      prepared.map((item) =>
        prisma.requestAttachment.create({
          data: {
            requestId,
            uploaderId: actor.id,
            originalName: item.originalName,
            mimeType: item.mimeType,
            sizeBytes: item.sizeBytes,
            storageKey: item.storageKey
          },
          select: {
            id: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true
          }
        })
      )
    );

    return created.map((row) => toAttachmentDto(requestId, row));
  } catch (err) {
    for (const key of writtenKeys) {
      await activeAttachmentStorage.delete(key);
    }
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "Failed to store one or more attachments. Please retry or remove the failed image.",
      500,
      "ATTACHMENT_UPLOAD_FAILED"
    );
  }
}

export async function getRequestAttachmentFile(
  actor: UserProfile,
  requestId: string,
  attachmentId: string
): Promise<{ buffer: Buffer; mimeType: string; originalName: string }> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, requesterId: true, assignedTechnicianId: true }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  assertRequestReadAccess(actor, target);

  const attachment = await prisma.requestAttachment.findFirst({
    where: { id: attachmentId, requestId }
  });

  if (!attachment) {
    throw new AppError("Attachment not found", 404, "ATTACHMENT_NOT_FOUND");
  }

  const buffer = await activeAttachmentStorage.read(attachment.storageKey);
  return {
    buffer,
    mimeType: attachment.mimeType,
    originalName: attachment.originalName
  };
}

export async function deleteRequestAttachment(
  actor: UserProfile,
  requestId: string,
  attachmentId: string
): Promise<void> {
  const target = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, requesterId: true, assignedTechnicianId: true }
  });

  if (!target) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  assertRequestOwnership(actor, target, { allowAdmin: true });

  const attachment = await prisma.requestAttachment.findFirst({
    where: { id: attachmentId, requestId }
  });

  if (!attachment) {
    throw new AppError("Attachment not found", 404, "ATTACHMENT_NOT_FOUND");
  }

  await prisma.requestAttachment.delete({ where: { id: attachment.id } });
  await activeAttachmentStorage.delete(attachment.storageKey);
}
