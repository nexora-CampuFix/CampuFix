import { promises as fs } from "fs";
import path from "path";
import { randomUUID } from "crypto";
import { Prisma, RequestStatus, UserProfile, UserRole } from "@prisma/client";
import sharp from "sharp";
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

export const REQUESTER_ATTACHMENT_MUTABLE_STATUSES: ReadonlySet<RequestStatus> =
  new Set([RequestStatus.SUBMITTED, RequestStatus.UNDER_REVIEW]);

export const singleAttachmentFileSchema = z.object({
  fileName: z.string().trim().min(1, "fileName is required").max(255),
  mimeType: z.string().trim().min(1, "mimeType is required"),
  contentBase64: z.string().min(1, "contentBase64 is required")
});

export const uploadAttachmentsSchema = z.object({
  files: z
    .array(singleAttachmentFileSchema)
    .min(1, "At least one file is required")
    .max(
      MAX_ATTACHMENTS_PER_REQUEST,
      `At most ${MAX_ATTACHMENTS_PER_REQUEST} attachments are allowed per request`
    )
});

export const replaceAttachmentSchema = singleAttachmentFileSchema;

export type AttachmentFileInput = z.infer<typeof singleAttachmentFileSchema>;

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
    try {
      await fs.unlink(targetPath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
        throw err;
      }
    }
  }
};

let activeAttachmentStorage: AttachmentStorage = localPrivateAttachmentStorage;

export function setAttachmentStorage(storage: AttachmentStorage): void {
  activeAttachmentStorage = storage;
}

export function resetAttachmentStorage(): void {
  activeAttachmentStorage = localPrivateAttachmentStorage;
}

type VerifiedImageMime = "image/jpeg" | "image/png" | "image/webp";

/**
 * Verifies actual image file signature using magic bytes (not just filename or declared MIME).
 * Returns the canonical MIME type or throws 400 INVALID_ATTACHMENT_CONTENT.
 */
export function detectVerifiedImageMime(buffer: Buffer): VerifiedImageMime {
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

/**
 * Validates declared MIME, size limit, magic bytes, and full decodable image content
 * using sharp, then re-encodes to a safe canonical format while stripping EXIF/metadata.
 */
export async function validateAndSanitizeImage(
  file: AttachmentFileInput,
  requestId: string
): Promise<{
  originalName: string;
  mimeType: VerifiedImageMime;
  sizeBytes: number;
  storageKey: string;
  buffer: Buffer;
}> {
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
  const rawBuffer = Buffer.from(base64Payload, "base64");

  if (rawBuffer.length === 0) {
    throw new AppError("Attachment file is empty", 400, "INVALID_ATTACHMENT_CONTENT");
  }

  if (rawBuffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new AppError(
      "Attachment exceeds the 5 MB per-file size limit",
      400,
      "ATTACHMENT_TOO_LARGE"
    );
  }

  const signatureMime = detectVerifiedImageMime(rawBuffer);

  let reencodedBuffer: Buffer;
  try {
    const image = sharp(rawBuffer, {
      failOn: "error",
      limitInputPixels: 268402689
    });
    const metadata = await image.metadata();

    const expectedFormat =
      signatureMime === "image/png"
        ? "png"
        : signatureMime === "image/webp"
          ? "webp"
          : "jpeg";

    if (
      metadata.format !== expectedFormat ||
      !metadata.width ||
      !metadata.height ||
      metadata.width <= 0 ||
      metadata.height <= 0
    ) {
      throw new AppError(
        "Attachment is malformed, corrupted, or not a valid decodable JPG, JPEG, PNG, or WEBP image",
        400,
        "INVALID_ATTACHMENT_CONTENT"
      );
    }

    // Re-encode to safe canonical format; sharp strips EXIF/XMP/IPTC metadata by default.
    const oriented = image.rotate();
    if (signatureMime === "image/png") {
      reencodedBuffer = await oriented.png().toBuffer();
    } else if (signatureMime === "image/webp") {
      reencodedBuffer = await oriented.webp({ quality: 90 }).toBuffer();
    } else {
      reencodedBuffer = await oriented.jpeg({ quality: 90, mozjpeg: false }).toBuffer();
    }
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "Attachment is malformed, corrupted, or not a valid decodable JPG, JPEG, PNG, or WEBP image",
      400,
      "INVALID_ATTACHMENT_CONTENT"
    );
  }

  if (reencodedBuffer.length === 0) {
    throw new AppError(
      "Attachment is malformed or empty after validation",
      400,
      "INVALID_ATTACHMENT_CONTENT"
    );
  }

  if (reencodedBuffer.length > MAX_ATTACHMENT_SIZE_BYTES) {
    throw new AppError(
      "Attachment exceeds the 5 MB per-file size limit",
      400,
      "ATTACHMENT_TOO_LARGE"
    );
  }

  const ext =
    signatureMime === "image/png"
      ? "png"
      : signatureMime === "image/webp"
        ? "webp"
        : "jpg";
  const storageKey = `${requestId}_${randomUUID()}.${ext}`;

  return {
    originalName: path.basename(file.fileName).slice(0, 255),
    mimeType: signatureMime,
    sizeBytes: reencodedBuffer.length,
    storageKey,
    buffer: reencodedBuffer
  };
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

/**
 * Acquires a row-level lock on the maintenance request inside the active transaction
 * so concurrent attachment mutations, approvals, and assignments are serialized.
 */
async function lockRequestRow(
  tx: Prisma.TransactionClient,
  requestId: string
): Promise<void> {
  if (typeof tx.$queryRaw === "function") {
    await tx.$queryRaw`SELECT id FROM "maintenance_requests" WHERE id = ${requestId} FOR UPDATE`;
  }
}

/**
 * Enforces SCRUM-32 requester attachment modification eligibility:
 * - Status must be SUBMITTED or UNDER_REVIEW.
 * - Request must never have been approved by an Admin (durable RequestStatusHistory check).
 * - Request must never have been assigned to a Technician (durable AssignmentHistory + current assignment check).
 */
async function assertRequesterAttachmentMutationAllowed(
  tx: Prisma.TransactionClient,
  target: {
    id: string;
    status: RequestStatus;
    assignedTechnicianId: string | null;
  }
): Promise<void> {
  if (!REQUESTER_ATTACHMENT_MUTABLE_STATUSES.has(target.status)) {
    throw new AppError(
      `Attachments cannot be modified when request status is ${target.status}`,
      409,
      "ATTACHMENT_MUTATION_LOCKED"
    );
  }

  if (target.assignedTechnicianId !== null) {
    throw new AppError(
      "Attachments are permanently locked once a technician has been assigned",
      409,
      "ATTACHMENT_MUTATION_LOCKED"
    );
  }

  const [priorApprovals, priorAssignments] = await Promise.all([
    tx.requestStatusHistory.count({
      where: {
        requestId: target.id,
        newStatus: RequestStatus.APPROVED
      }
    }),
    tx.assignmentHistory.count({
      where: {
        requestId: target.id
      }
    })
  ]);

  if (priorApprovals > 0) {
    throw new AppError(
      "Attachments are permanently locked after administrator approval",
      409,
      "ATTACHMENT_MUTATION_LOCKED"
    );
  }

  if (priorAssignments > 0) {
    throw new AppError(
      "Attachments are permanently locked after a technician assignment has occurred",
      409,
      "ATTACHMENT_MUTATION_LOCKED"
    );
  }
}

export async function uploadRequestAttachments(
  actor: UserProfile,
  requestId: string,
  files: AttachmentFileInput[]
): Promise<AttachmentDto[]> {
  // Fast pre-check before heavy image decoding
  const initialTarget = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, requesterId: true, assignedTechnicianId: true, status: true }
  });

  if (!initialTarget) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  assertRequestOwnership(actor, initialTarget, { allowAdmin: false });

  // Validate, decode, re-encode, and strip metadata before acquiring DB lock or writing storage
  const prepared: Array<Awaited<ReturnType<typeof validateAndSanitizeImage>>> = [];
  for (const file of files) {
    prepared.push(await validateAndSanitizeImage(file, requestId));
  }

  const writtenKeys: string[] = [];
  try {
    const created = await prisma.$transaction(async (tx) => {
      await lockRequestRow(tx, requestId);

      const target = await tx.maintenanceRequest.findUnique({
        where: { id: requestId },
        select: { id: true, requesterId: true, assignedTechnicianId: true, status: true }
      });

      if (!target) {
        throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
      }

      assertRequestOwnership(actor, target, { allowAdmin: false });
      await assertRequesterAttachmentMutationAllowed(tx, target);

      const existingCount = await tx.requestAttachment.count({
        where: { requestId }
      });

      if (existingCount + prepared.length > MAX_ATTACHMENTS_PER_REQUEST) {
        throw new AppError(
          `A maintenance request can have at most ${MAX_ATTACHMENTS_PER_REQUEST} attachments`,
          400,
          "ATTACHMENT_LIMIT_EXCEEDED"
        );
      }

      for (const item of prepared) {
        await activeAttachmentStorage.save(item.storageKey, item.buffer);
        writtenKeys.push(item.storageKey);
      }

      const rows = [];
      for (const item of prepared) {
        const row = await tx.requestAttachment.create({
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
        });
        rows.push(row);
      }

      return rows;
    });

    return created.map((row) => toAttachmentDto(requestId, row));
  } catch (err) {
    for (const key of writtenKeys) {
      await activeAttachmentStorage.delete(key).catch(() => undefined);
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

export async function replaceRequestAttachment(
  actor: UserProfile,
  requestId: string,
  attachmentId: string,
  file: AttachmentFileInput
): Promise<AttachmentDto> {
  // Fast pre-check before heavy image decoding
  const initialTarget = await prisma.maintenanceRequest.findUnique({
    where: { id: requestId },
    select: { id: true, requesterId: true, assignedTechnicianId: true, status: true }
  });

  if (!initialTarget) {
    throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
  }

  assertRequestOwnership(actor, initialTarget, { allowAdmin: false });

  // Complete validation, decoding, and re-encoding BEFORE touching existing attachment
  const prepared = await validateAndSanitizeImage(file, requestId);

  let newFileWritten = false;
  let oldStorageKeyToDelete: string | null = null;

  try {
    const updated = await prisma.$transaction(async (tx) => {
      await lockRequestRow(tx, requestId);

      const target = await tx.maintenanceRequest.findUnique({
        where: { id: requestId },
        select: { id: true, requesterId: true, assignedTechnicianId: true, status: true }
      });

      if (!target) {
        throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
      }

      assertRequestOwnership(actor, target, { allowAdmin: false });
      await assertRequesterAttachmentMutationAllowed(tx, target);

      const existing = await tx.requestAttachment.findFirst({
        where: { id: attachmentId, requestId }
      });

      if (!existing) {
        throw new AppError("Attachment not found", 404, "ATTACHMENT_NOT_FOUND");
      }

      await activeAttachmentStorage.save(prepared.storageKey, prepared.buffer);
      newFileWritten = true;
      oldStorageKeyToDelete = existing.storageKey;

      return tx.requestAttachment.update({
        where: { id: existing.id },
        data: {
          uploaderId: actor.id,
          originalName: prepared.originalName,
          mimeType: prepared.mimeType,
          sizeBytes: prepared.sizeBytes,
          storageKey: prepared.storageKey
        },
        select: {
          id: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
          createdAt: true
        }
      });
    });

    if (oldStorageKeyToDelete) {
      await activeAttachmentStorage.delete(oldStorageKeyToDelete).catch(() => undefined);
    }

    return toAttachmentDto(requestId, updated);
  } catch (err) {
    if (newFileWritten) {
      await activeAttachmentStorage.delete(prepared.storageKey).catch(() => undefined);
    }
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(
      "Failed to replace attachment. The existing attachment was preserved.",
      500,
      "ATTACHMENT_REPLACE_FAILED"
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
  await prisma.$transaction(async (tx) => {
    await lockRequestRow(tx, requestId);

    const target = await tx.maintenanceRequest.findUnique({
      where: { id: requestId },
      select: { id: true, requesterId: true, assignedTechnicianId: true, status: true }
    });

    if (!target) {
      throw new AppError("Maintenance request not found", 404, "REQUEST_NOT_FOUND");
    }

    assertRequestOwnership(actor, target, { allowAdmin: true });

    if (
      target.status === RequestStatus.RESOLVED ||
      target.status === RequestStatus.CLOSED
    ) {
      throw new AppError(
        `Attachments cannot be modified once a request is ${target.status}`,
        409,
        "ATTACHMENT_MUTATION_LOCKED"
      );
    }

    if (actor.role !== UserRole.ADMIN) {
      await assertRequesterAttachmentMutationAllowed(tx, target);
    }

    const attachment = await tx.requestAttachment.findFirst({
      where: { id: attachmentId, requestId }
    });

    if (!attachment) {
      throw new AppError("Attachment not found", 404, "ATTACHMENT_NOT_FOUND");
    }

    await tx.requestAttachment.delete({ where: { id: attachment.id } });

    try {
      await activeAttachmentStorage.delete(attachment.storageKey);
    } catch {
      throw new AppError(
        "Failed to remove stored attachment file. Please retry.",
        500,
        "ATTACHMENT_DELETE_FAILED"
      );
    }
  });
}
