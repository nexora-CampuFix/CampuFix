import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import { AccountStatus, UserProfile, UserRole } from "@prisma/client";

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    findUnique: vi.fn()
  },
  requestAttachment: {
    count: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    delete: vi.fn()
  },
  $transaction: vi.fn()
}));

vi.mock("../src/config/prisma.js", () => ({
  prisma: prismaMock
}));

import {
  MAX_ATTACHMENTS_PER_REQUEST,
  MAX_ATTACHMENT_SIZE_BYTES,
  AttachmentStorage,
  deleteRequestAttachment,
  getRequestAttachmentFile,
  resetAttachmentStorage,
  setAttachmentStorage,
  uploadAttachmentsSchema,
  uploadRequestAttachments
} from "../src/modules/maintenance-requests/maintenance-request.attachments.js";
import { createApp } from "../src/app.js";

const REQUEST_ID = "11111111-1111-4111-8111-111111111111";
const ATTACHMENT_ID = "22222222-2222-4222-8222-222222222222";
const OWNER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OTHER_STUDENT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ASSIGNED_TECH_ID = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const UNASSIGNED_TECH_ID = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const ADMIN_ID = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";

function makeProfile(
  id: string,
  role: UserRole,
  accountStatus: AccountStatus = AccountStatus.ACTIVE
): UserProfile {
  const now = new Date("2026-12-10T00:00:00.000Z");
  return {
    id,
    authUserId: `auth-${id}`,
    email: `${role.toLowerCase()}-${id.slice(0, 4)}@campufix.test`,
    displayName: `${role} User`,
    role,
    accountStatus,
    createdAt: now,
    updatedAt: now
  };
}

const VALID_JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const VALID_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const VALID_WEBP = Buffer.concat([
  Buffer.from("RIFF", "ascii"),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from("WEBP", "ascii"),
  Buffer.from([0x56, 0x50, 0x38, 0x20])
]);

function createInMemoryStorage(): {
  storage: AttachmentStorage;
  store: Map<string, Buffer>;
  deletedKeys: string[];
} {
  const store = new Map<string, Buffer>();
  const deletedKeys: string[] = [];

  const storage: AttachmentStorage = {
    async save(storageKey: string, buffer: Buffer): Promise<void> {
      store.set(storageKey, Buffer.from(buffer));
    },
    async read(storageKey: string): Promise<Buffer> {
      const data = store.get(storageKey);
      if (!data) {
        throw new Error(`Missing storage key: ${storageKey}`);
      }
      return Buffer.from(data);
    },
    async delete(storageKey: string): Promise<void> {
      deletedKeys.push(storageKey);
      store.delete(storageKey);
    }
  };

  return { storage, store, deletedKeys };
}

describe("Source Item 37: Isolated Private Attachment Storage, Validation & Ownership", () => {
  const ownerStudent = makeProfile(OWNER_ID, UserRole.STUDENT);
  const ownerStaff = makeProfile(OWNER_ID, UserRole.STAFF);
  const otherStudent = makeProfile(OTHER_STUDENT_ID, UserRole.STUDENT);
  const assignedTech = makeProfile(ASSIGNED_TECH_ID, UserRole.TECHNICIAN);
  const unassignedTech = makeProfile(UNASSIGNED_TECH_ID, UserRole.TECHNICIAN);
  const adminUser = makeProfile(ADMIN_ID, UserRole.ADMIN);
  const suspendedOwner = makeProfile(OWNER_ID, UserRole.STUDENT, AccountStatus.SUSPENDED);

  const baseTargetRequest = {
    id: REQUEST_ID,
    requesterId: OWNER_ID,
    assignedTechnicianId: ASSIGNED_TECH_ID
  };

  let mem: ReturnType<typeof createInMemoryStorage>;

  beforeEach(() => {
    vi.clearAllMocks();
    mem = createInMemoryStorage();
    setAttachmentStorage(mem.storage);

    prismaMock.maintenanceRequest.findUnique.mockResolvedValue(baseTargetRequest);
    prismaMock.requestAttachment.count.mockResolvedValue(0);
    prismaMock.requestAttachment.create.mockImplementation((args: { data: Record<string, unknown> }) => ({
      __createArgs: args.data
    }));
    prismaMock.$transaction.mockImplementation(async (ops: Array<{ __createArgs: Record<string, unknown> }>) =>
      ops.map((op, index) => ({
        id: `33333333-3333-4333-8333-33333333330${index}`,
        originalName: op.__createArgs.originalName as string,
        mimeType: op.__createArgs.mimeType as string,
        sizeBytes: op.__createArgs.sizeBytes as number,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      }))
    );
  });

  afterEach(() => {
    resetAttachmentStorage();
  });

  describe("1. Content, Size, and Count Validation", () => {
    it("accepts valid JPEG, PNG, and WEBP images and stores them privately", async () => {
      const result = await uploadRequestAttachments(ownerStudent, REQUEST_ID, [
        { fileName: "../nested/leak.jpg", mimeType: "image/jpeg", contentBase64: VALID_JPEG.toString("base64") },
        { fileName: "wire.png", mimeType: "image/png", contentBase64: `data:image/png;base64,${VALID_PNG.toString("base64")}` },
        { fileName: "panel.webp", mimeType: "image/webp", contentBase64: VALID_WEBP.toString("base64") }
      ]);

      expect(result).toHaveLength(3);
      expect(result[0]?.originalName).toBe("leak.jpg");
      expect(result[0]?.mimeType).toBe("image/jpeg");
      expect(result[1]?.mimeType).toBe("image/png");
      expect(result[2]?.mimeType).toBe("image/webp");
      for (const att of result) {
        expect(att.url).toBe(`/api/v1/requests/${REQUEST_ID}/attachments/${att.id}`);
        expect(att.url).not.toMatch(/^https?:\/\//i);
      }
      expect(mem.store.size).toBe(3);
    });

    it("rejects unsupported declared MIME types (SVG, PDF, GIF)", async () => {
      for (const badMime of ["image/svg+xml", "application/pdf", "image/gif"]) {
        await expect(
          uploadRequestAttachments(ownerStudent, REQUEST_ID, [
            { fileName: "bad.file", mimeType: badMime, contentBase64: VALID_PNG.toString("base64") }
          ])
        ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_TYPE" });
      }
      expect(mem.store.size).toBe(0);
    });

    it("rejects spoofed content (non-image bytes claiming to be PNG/JPEG)", async () => {
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          {
            fileName: "shell.png",
            mimeType: "image/png",
            contentBase64: Buffer.from("<script>alert(1)</script>").toString("base64")
          }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_CONTENT" });
      expect(mem.store.size).toBe(0);
    });

    it("rejects empty file payloads", async () => {
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          {
            fileName: "empty.png",
            mimeType: "image/png",
            contentBase64: "data:image/png;base64,"
          }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_CONTENT" });
      expect(mem.store.size).toBe(0);
    });

    it("enforces the 5 MB per-file size limit (accepts exact 5 MB, rejects 5 MB + 1 byte)", async () => {
      const exact5Mb = Buffer.concat([
        VALID_PNG,
        Buffer.alloc(MAX_ATTACHMENT_SIZE_BYTES - VALID_PNG.length)
      ]);
      expect(exact5Mb.length).toBe(MAX_ATTACHMENT_SIZE_BYTES);

      const ok = await uploadRequestAttachments(ownerStudent, REQUEST_ID, [
        { fileName: "exact-5mb.png", mimeType: "image/png", contentBase64: exact5Mb.toString("base64") }
      ]);
      expect(ok).toHaveLength(1);
      expect(ok[0]?.sizeBytes).toBe(MAX_ATTACHMENT_SIZE_BYTES);

      const over5Mb = Buffer.concat([
        VALID_PNG,
        Buffer.alloc(MAX_ATTACHMENT_SIZE_BYTES - VALID_PNG.length + 1)
      ]);
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "over-5mb.png", mimeType: "image/png", contentBase64: over5Mb.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "ATTACHMENT_TOO_LARGE" });
    });

    it("enforces max 5 attachments per request (both batch schema and cumulative DB count)", async () => {
      expect(MAX_ATTACHMENTS_PER_REQUEST).toBe(5);

      const batchOf6 = uploadAttachmentsSchema.safeParse({
        files: Array.from({ length: 6 }, (_, i) => ({
          fileName: `img-${i}.png`,
          mimeType: "image/png",
          contentBase64: VALID_PNG.toString("base64")
        }))
      });
      expect(batchOf6.success).toBe(false);

      // 3 existing + 3 new = 6 -> rejected
      prismaMock.requestAttachment.count.mockResolvedValueOnce(3);
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "a.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "b.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "c.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "ATTACHMENT_LIMIT_EXCEEDED" });
      expect(mem.store.size).toBe(0);

      // 3 existing + 2 new = 5 -> allowed
      prismaMock.requestAttachment.count.mockResolvedValueOnce(3);
      const allowed = await uploadRequestAttachments(ownerStaff, REQUEST_ID, [
        { fileName: "a.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
        { fileName: "b.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
      ]);
      expect(allowed).toHaveLength(2);
    });
  });

  describe("2. Ownership & Cross-User Scoped Access", () => {
    it("denies upload by unrelated student, admin, assigned technician, or suspended owner", async () => {
      const sampleFile = [
        { fileName: "photo.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
      ];

      await expect(uploadRequestAttachments(otherStudent, REQUEST_ID, sampleFile)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN"
      });
      await expect(uploadRequestAttachments(adminUser, REQUEST_ID, sampleFile)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN"
      });
      await expect(uploadRequestAttachments(assignedTech, REQUEST_ID, sampleFile)).rejects.toMatchObject({
        statusCode: 403,
        code: "FORBIDDEN"
      });
      await expect(uploadRequestAttachments(suspendedOwner, REQUEST_ID, sampleFile)).rejects.toMatchObject({
        statusCode: 403,
        code: "ACCOUNT_SUSPENDED"
      });
      expect(mem.store.size).toBe(0);
    });

    it("scopes private download access to owner, assigned technician, and admin; denies other users", async () => {
      const storageKey = `${REQUEST_ID}_stored.png`;
      await mem.storage.save(storageKey, VALID_PNG);

      prismaMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "evidence.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });

      // Allowed actors: owner, assigned technician, admin
      for (const actor of [ownerStudent, assignedTech, adminUser]) {
        const downloaded = await getRequestAttachmentFile(actor, REQUEST_ID, ATTACHMENT_ID);
        expect(downloaded.mimeType).toBe("image/png");
        expect(downloaded.originalName).toBe("evidence.png");
        expect(downloaded.buffer.equals(VALID_PNG)).toBe(true);
      }

      // Denied actors: another student, unassigned technician, suspended owner
      await expect(
        getRequestAttachmentFile(otherStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await expect(
        getRequestAttachmentFile(unassignedTech, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await expect(
        getRequestAttachmentFile(suspendedOwner, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "ACCOUNT_SUSPENDED" });
    });

    it("rejects cross-request attachmentId probing with 404 ATTACHMENT_NOT_FOUND", async () => {
      prismaMock.requestAttachment.findFirst.mockResolvedValueOnce(null);

      await expect(
        getRequestAttachmentFile(ownerStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 404, code: "ATTACHMENT_NOT_FOUND" });
    });

    it("allows owner and admin to delete attachments (removing stored bytes), denies other users and technicians", async () => {
      const storageKey = `${REQUEST_ID}_del.png`;
      await mem.storage.save(storageKey, VALID_PNG);
      prismaMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "del.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });
      prismaMock.requestAttachment.delete.mockResolvedValue({ id: ATTACHMENT_ID });

      await expect(
        deleteRequestAttachment(otherStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await expect(
        deleteRequestAttachment(assignedTech, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID);
      expect(mem.store.has(storageKey)).toBe(false);

      // Re-seed and verify admin can also delete
      await mem.storage.save(storageKey, VALID_PNG);
      await deleteRequestAttachment(adminUser, REQUEST_ID, ATTACHMENT_ID);
      expect(mem.store.has(storageKey)).toBe(false);
    });

    it("rejects unauthenticated HTTP download requests with 401", async () => {
      const app = createApp();
      const res = await request(app).get(
        `/api/v1/requests/${REQUEST_ID}/attachments/${ATTACHMENT_ID}`
      );
      expect(res.status).toBe(401);
    });
  });

  describe("3. Storage Failure Rollback & Cleanup", () => {
    it("cleans up already-written files if a subsequent file fails to save", async () => {
      const written: string[] = [];
      const cleaned: string[] = [];

      setAttachmentStorage({
        async save(key: string) {
          if (written.length === 1) {
            throw new Error("Simulated storage write outage");
          }
          written.push(key);
        },
        async read() {
          return Buffer.alloc(0);
        },
        async delete(key: string) {
          cleaned.push(key);
        }
      });

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "first.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "second.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_UPLOAD_FAILED" });

      expect(written).toHaveLength(1);
      expect(cleaned).toEqual(written);
      expect(prismaMock.$transaction).not.toHaveBeenCalled();
    });

    it("cleans up all written files if the database metadata transaction fails", async () => {
      prismaMock.$transaction.mockRejectedValueOnce(new Error("Simulated DB failure"));

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "a.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "b.png", mimeType: "image/png", contentBase64: VALID_JPEG.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_UPLOAD_FAILED" });

      expect(mem.deletedKeys).toHaveLength(2);
      expect(mem.store.size).toBe(0);
    });
  });
});
