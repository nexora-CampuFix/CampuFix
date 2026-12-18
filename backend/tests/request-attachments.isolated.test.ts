import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from "vitest";
import request from "supertest";
import sharp from "sharp";
import { AccountStatus, RequestStatus, UserProfile, UserRole } from "@prisma/client";

const txMock = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  maintenanceRequest: {
    findUnique: vi.fn()
  },
  requestStatusHistory: {
    count: vi.fn()
  },
  assignmentHistory: {
    count: vi.fn()
  },
  requestAttachment: {
    count: vi.fn(),
    create: vi.fn(),
    findFirst: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  }
}));

const prismaMock = vi.hoisted(() => ({
  maintenanceRequest: {
    findUnique: vi.fn()
  },
  requestAttachment: {
    findFirst: vi.fn()
  },
  userProfile: {
    findUnique: vi.fn()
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
  createSupabaseAttachmentStorage,
  deleteRequestAttachment,
  getRequestAttachmentFile,
  replaceRequestAttachment,
  resetAttachmentStorage,
  setAttachmentStorage,
  uploadAttachmentsSchema,
  uploadRequestAttachments
} from "../src/modules/maintenance-requests/maintenance-request.attachments.js";
import { createApp } from "../src/app.js";
import {
  resetTokenVerifier,
  setTokenVerifier
} from "../src/modules/auth/auth.service.js";
import type { User } from "@supabase/supabase-js";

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

describe("SCRUM-32 & Item 37: Isolated Private Attachment Storage, Decoding, Lifecycle Locks & Ownership", () => {
  const ownerStudent = makeProfile(OWNER_ID, UserRole.STUDENT);
  const ownerStaff = makeProfile(OWNER_ID, UserRole.STAFF);
  const otherStudent = makeProfile(OTHER_STUDENT_ID, UserRole.STUDENT);
  const assignedTech = makeProfile(ASSIGNED_TECH_ID, UserRole.TECHNICIAN);
  const unassignedTech = makeProfile(UNASSIGNED_TECH_ID, UserRole.TECHNICIAN);
  const adminUser = makeProfile(ADMIN_ID, UserRole.ADMIN);
  const suspendedOwner = makeProfile(OWNER_ID, UserRole.STUDENT, AccountStatus.SUSPENDED);

  let VALID_JPEG: Buffer;
  let VALID_JPEG_WITH_EXIF: Buffer;
  let VALID_PNG: Buffer;
  let VALID_WEBP: Buffer;

  const baseTargetRequest = {
    id: REQUEST_ID,
    requesterId: OWNER_ID,
    assignedTechnicianId: null as string | null,
    status: RequestStatus.SUBMITTED as RequestStatus
  };

  let mem: ReturnType<typeof createInMemoryStorage>;
  let createSeq = 0;

  beforeAll(async () => {
    const pixel = {
      create: {
        width: 4,
        height: 4,
        channels: 3 as const,
        background: { r: 24, g: 112, b: 204 }
      }
    };
    VALID_JPEG = await sharp(pixel).jpeg().toBuffer();
    VALID_JPEG_WITH_EXIF = await sharp(pixel)
      .withExif({ IFD0: { ImageDescription: "SecretGPSCameraInfo" } })
      .jpeg()
      .toBuffer();
    VALID_PNG = await sharp(pixel).png().toBuffer();
    VALID_WEBP = await sharp(pixel).webp().toBuffer();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    createSeq = 0;
    mem = createInMemoryStorage();
    setAttachmentStorage(mem.storage);

    prismaMock.maintenanceRequest.findUnique.mockResolvedValue({ ...baseTargetRequest });
    txMock.$queryRaw.mockResolvedValue([{ id: REQUEST_ID }]);
    txMock.maintenanceRequest.findUnique.mockResolvedValue({ ...baseTargetRequest });
    txMock.requestStatusHistory.count.mockResolvedValue(0);
    txMock.assignmentHistory.count.mockResolvedValue(0);
    txMock.requestAttachment.count.mockResolvedValue(0);
    txMock.requestAttachment.create.mockImplementation(
      async (args: { data: Record<string, unknown> }) => {
        createSeq += 1;
        return {
          id: `33333333-3333-4333-8333-33333333330${createSeq}`,
          originalName: args.data.originalName as string,
          mimeType: args.data.mimeType as string,
          sizeBytes: args.data.sizeBytes as number,
          createdAt: new Date("2026-12-10T10:00:00.000Z")
        };
      }
    );
    txMock.requestAttachment.update.mockImplementation(
      async (args: { where: { id: string }; data: Record<string, unknown> }) => ({
        id: args.where.id,
        originalName: args.data.originalName as string,
        mimeType: args.data.mimeType as string,
        sizeBytes: args.data.sizeBytes as number,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      })
    );
    prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof txMock) => unknown) =>
      fn(txMock)
    );
  });

  afterEach(() => {
    resetAttachmentStorage();
  });

  describe("1. Content Decoding, Re-encoding, Metadata Stripping, Size & Count Validation", () => {
    it("decodes and re-encodes valid JPEG, PNG, and WEBP images, strips EXIF metadata, and stores privately", async () => {
      // Confirm source JPEG actually contains EXIF metadata before upload
      const sourceMeta = await sharp(VALID_JPEG_WITH_EXIF).metadata();
      expect(sourceMeta.exif).toBeDefined();

      const result = await uploadRequestAttachments(ownerStudent, REQUEST_ID, [
        {
          fileName: "../nested/leak.jpg",
          mimeType: "image/jpeg",
          contentBase64: VALID_JPEG_WITH_EXIF.toString("base64")
        },
        {
          fileName: "wire.png",
          mimeType: "image/png",
          contentBase64: `data:image/png;base64,${VALID_PNG.toString("base64")}`
        },
        {
          fileName: "panel.webp",
          mimeType: "image/webp",
          contentBase64: VALID_WEBP.toString("base64")
        }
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

      // Verify stored JPEG was re-encoded without EXIF metadata
      const storedJpegEntry = Array.from(mem.store.entries()).find(([k]) => k.endsWith(".jpg"));
      expect(storedJpegEntry).toBeDefined();
      const storedMeta = await sharp(storedJpegEntry![1]).metadata();
      expect(storedMeta.format).toBe("jpeg");
      expect(storedMeta.exif).toBeUndefined();
      expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);
    });

    it("rejects corrupted/truncated files even when magic bytes are valid", async () => {
      const corruptedPng = Buffer.from([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
        0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52, 0xff, 0xff
      ]);

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          {
            fileName: "corrupted.png",
            mimeType: "image/png",
            contentBase64: corruptedPng.toString("base64")
          }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_CONTENT" });
      expect(mem.store.size).toBe(0);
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

    it("rejects spoofed content and empty payloads", async () => {
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          {
            fileName: "shell.png",
            mimeType: "image/png",
            contentBase64: Buffer.from("<script>alert(1)</script>").toString("base64")
          }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_CONTENT" });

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

    it("rejects files exceeding the 5 MB per-file size limit", async () => {
      const over5Mb = Buffer.concat([
        VALID_PNG,
        Buffer.alloc(MAX_ATTACHMENT_SIZE_BYTES - VALID_PNG.length + 1)
      ]);
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "over-5mb.png", mimeType: "image/png", contentBase64: over5Mb.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "ATTACHMENT_TOO_LARGE" });
      expect(mem.store.size).toBe(0);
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
      txMock.requestAttachment.count.mockResolvedValueOnce(3);
      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          { fileName: "a.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "b.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
          { fileName: "c.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
        ])
      ).rejects.toMatchObject({ statusCode: 400, code: "ATTACHMENT_LIMIT_EXCEEDED" });
      expect(mem.store.size).toBe(0);

      // 3 existing + 2 new = 5 -> allowed
      txMock.requestAttachment.count.mockResolvedValueOnce(3);
      const allowed = await uploadRequestAttachments(ownerStaff, REQUEST_ID, [
        { fileName: "a.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") },
        { fileName: "b.png", mimeType: "image/png", contentBase64: VALID_PNG.toString("base64") }
      ]);
      expect(allowed).toHaveLength(2);
    });
  });

  describe("2. Lifecycle & Permanent Historical Lock Enforcement", () => {
    const sampleFile = () => ({
      fileName: "evidence.png",
      mimeType: "image/png",
      contentBase64: VALID_PNG.toString("base64")
    });

    it("allows upload, replace, and delete while status is UNDER_REVIEW with no prior approval or assignment", async () => {
      const underReviewTarget = {
        ...baseTargetRequest,
        status: RequestStatus.UNDER_REVIEW
      };
      prismaMock.maintenanceRequest.findUnique.mockResolvedValue(underReviewTarget);
      txMock.maintenanceRequest.findUnique.mockResolvedValue(underReviewTarget);

      const uploaded = await uploadRequestAttachments(ownerStudent, REQUEST_ID, [sampleFile()]);
      expect(uploaded).toHaveLength(1);

      const oldKey = `${REQUEST_ID}_old.png`;
      await mem.storage.save(oldKey, VALID_PNG);
      txMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "old.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey: oldKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });

      const replaced = await replaceRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID, {
        fileName: "new.webp",
        mimeType: "image/webp",
        contentBase64: VALID_WEBP.toString("base64")
      });
      expect(replaced.mimeType).toBe("image/webp");
      expect(mem.store.has(oldKey)).toBe(false);

      const delKey = `${REQUEST_ID}_del.png`;
      await mem.storage.save(delKey, VALID_PNG);
      txMock.requestAttachment.findFirst.mockResolvedValueOnce({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "del.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey: delKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });
      txMock.requestAttachment.delete.mockResolvedValueOnce({ id: ATTACHMENT_ID });

      await deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID);
      expect(mem.store.has(delKey)).toBe(false);
    });

    it("rejects requester upload, replace, and delete on APPROVED, ASSIGNED, IN_PROGRESS, RESOLVED, REJECTED, and CANCELLED requests", async () => {
      const lockedStatuses: RequestStatus[] = [
        RequestStatus.APPROVED,
        RequestStatus.ASSIGNED,
        RequestStatus.IN_PROGRESS,
        RequestStatus.RESOLVED,
        RequestStatus.REJECTED,
        RequestStatus.CANCELLED
      ];

      for (const status of lockedStatuses) {
        const lockedTarget = {
          ...baseTargetRequest,
          status
        };
        prismaMock.maintenanceRequest.findUnique.mockResolvedValue(lockedTarget);
        txMock.maintenanceRequest.findUnique.mockResolvedValue(lockedTarget);

        await expect(
          uploadRequestAttachments(ownerStudent, REQUEST_ID, [sampleFile()])
        ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

        await expect(
          replaceRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID, sampleFile())
        ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

        await expect(
          deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID)
        ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });
      }
      expect(mem.store.size).toBe(0);
    });

    it("permanently locks requester mutations if prior approval or prior assignment exists in history, even if unassigned/UNDER_REVIEW", async () => {
      const target = {
        ...baseTargetRequest,
        status: RequestStatus.UNDER_REVIEW,
        assignedTechnicianId: null
      };
      prismaMock.maintenanceRequest.findUnique.mockResolvedValue(target);
      txMock.maintenanceRequest.findUnique.mockResolvedValue(target);

      // Historical approval lock
      txMock.requestStatusHistory.count.mockResolvedValue(1);
      txMock.assignmentHistory.count.mockResolvedValue(0);

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [sampleFile()])
      ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

      await expect(
        deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

      // Historical assignment lock (even after technician removed)
      txMock.requestStatusHistory.count.mockResolvedValue(0);
      txMock.assignmentHistory.count.mockResolvedValue(1);

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [sampleFile()])
      ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

      await expect(
        replaceRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID, sampleFile())
      ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });
    });

    it("guards against concurrent Admin approval/assignment racing with a stale upload", async () => {
      // Pre-check sees SUBMITTED, but inside locked transaction status is already APPROVED
      prismaMock.maintenanceRequest.findUnique.mockResolvedValueOnce({
        ...baseTargetRequest,
        status: RequestStatus.SUBMITTED
      });
      txMock.maintenanceRequest.findUnique.mockResolvedValueOnce({
        ...baseTargetRequest,
        status: RequestStatus.APPROVED
      });

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [sampleFile()])
      ).rejects.toMatchObject({ statusCode: 409, code: "ATTACHMENT_MUTATION_LOCKED" });

      expect(txMock.$queryRaw).toHaveBeenCalledTimes(1);
      expect(mem.store.size).toBe(0);
    });

    it("retains authorized read-only download access on RESOLVED, REJECTED, and CANCELLED requests", async () => {
      const storageKey = `${REQUEST_ID}_readonly.png`;
      await mem.storage.save(storageKey, VALID_PNG);
      prismaMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "readonly.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });

      for (const status of [RequestStatus.RESOLVED, RequestStatus.REJECTED, RequestStatus.CANCELLED]) {
        prismaMock.maintenanceRequest.findUnique.mockResolvedValueOnce({
          id: REQUEST_ID,
          requesterId: OWNER_ID,
          assignedTechnicianId: ASSIGNED_TECH_ID,
          status
        });
        const downloaded = await getRequestAttachmentFile(ownerStudent, REQUEST_ID, ATTACHMENT_ID);
        expect(downloaded.buffer.equals(VALID_PNG)).toBe(true);
      }
    });
  });

  describe("3. Ownership & Cross-User Scoped Access", () => {
    it("denies upload and replace by unrelated student, admin, assigned technician, or suspended owner", async () => {
      const sampleFile = {
        fileName: "photo.png",
        mimeType: "image/png",
        contentBase64: VALID_PNG.toString("base64")
      };

      for (const actor of [otherStudent, adminUser, assignedTech]) {
        await expect(
          uploadRequestAttachments(actor, REQUEST_ID, [sampleFile])
        ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

        await expect(
          replaceRequestAttachment(actor, REQUEST_ID, ATTACHMENT_ID, sampleFile)
        ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });
      }

      await expect(
        uploadRequestAttachments(suspendedOwner, REQUEST_ID, [sampleFile])
      ).rejects.toMatchObject({ statusCode: 403, code: "ACCOUNT_SUSPENDED" });
      expect(mem.store.size).toBe(0);
    });

    it("scopes private download access to owner, assigned technician, and admin; denies other users", async () => {
      const assignedTarget = {
        id: REQUEST_ID,
        requesterId: OWNER_ID,
        assignedTechnicianId: ASSIGNED_TECH_ID
      };
      prismaMock.maintenanceRequest.findUnique.mockResolvedValue(assignedTarget);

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

      for (const actor of [ownerStudent, assignedTech, adminUser]) {
        const downloaded = await getRequestAttachmentFile(actor, REQUEST_ID, ATTACHMENT_ID);
        expect(downloaded.mimeType).toBe("image/png");
        expect(downloaded.originalName).toBe("evidence.png");
        expect(downloaded.buffer.equals(VALID_PNG)).toBe(true);
      }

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

    it("allows admin delete even on locked requests, while denying other students and technicians", async () => {
      const lockedTarget = {
        id: REQUEST_ID,
        requesterId: OWNER_ID,
        assignedTechnicianId: ASSIGNED_TECH_ID,
        status: RequestStatus.ASSIGNED
      };
      txMock.maintenanceRequest.findUnique.mockResolvedValue(lockedTarget);

      const storageKey = `${REQUEST_ID}_admin_del.png`;
      await mem.storage.save(storageKey, VALID_PNG);
      txMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "del.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });
      txMock.requestAttachment.delete.mockResolvedValue({ id: ATTACHMENT_ID });

      await expect(
        deleteRequestAttachment(otherStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await expect(
        deleteRequestAttachment(assignedTech, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 403, code: "FORBIDDEN" });

      await deleteRequestAttachment(adminUser, REQUEST_ID, ATTACHMENT_ID);
      expect(mem.store.has(storageKey)).toBe(false);
    });

    it("rejects unauthenticated HTTP download and replace requests with 401", async () => {
      const app = createApp();
      const getRes = await request(app).get(
        `/api/v1/requests/${REQUEST_ID}/attachments/${ATTACHMENT_ID}`
      );
      expect(getRes.status).toBe(401);

      const putRes = await request(app)
        .put(`/api/v1/requests/${REQUEST_ID}/attachments/${ATTACHMENT_ID}`)
        .send({
          fileName: "new.png",
          mimeType: "image/png",
          contentBase64: VALID_PNG.toString("base64")
        });
      expect(putRes.status).toBe(401);
    });

    it("streams attachments with non-ASCII/Turkish filenames using safe RFC 5987 Content-Disposition and private no-store caching", async () => {
      const storageKey = `${REQUEST_ID}_turkish.png`;
      await mem.storage.save(storageKey, VALID_PNG);

      prismaMock.userProfile.findUnique.mockResolvedValueOnce(ownerStudent);
      prismaMock.maintenanceRequest.findUnique.mockResolvedValueOnce({
        id: REQUEST_ID,
        requesterId: OWNER_ID,
        assignedTechnicianId: ASSIGNED_TECH_ID
      });
      prismaMock.requestAttachment.findFirst.mockResolvedValueOnce({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "arızalı_ışık_fotoğraf.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-16T10:00:00.000Z")
      });

      setTokenVerifier({
        verifyToken: async () =>
          ({ id: ownerStudent.authUserId, email: ownerStudent.email }) as User
      });

      try {
        const app = createApp();
        const res = await request(app)
          .get(`/api/v1/requests/${REQUEST_ID}/attachments/${ATTACHMENT_ID}`)
          .set("Authorization", "Bearer owner-token");

        expect(res.status).toBe(200);
        expect(res.headers["content-type"]).toContain("image/png");
        expect(res.headers["cache-control"]).toBe("private, no-store");
        expect(res.headers["x-content-type-options"]).toBe("nosniff");
        expect(res.headers["content-disposition"]).toBe(
          `inline; filename="ar_zal_____k_foto_raf.png"; filename*=UTF-8''ar%C4%B1zal%C4%B1_%C4%B1%C5%9F%C4%B1k_foto%C4%9Fraf.png`
        );
        expect(Buffer.from(res.body).equals(VALID_PNG)).toBe(true);
      } finally {
        resetTokenVerifier();
      }
    });
  });

  describe("4. Replacement Safety & Storage Failure Rollback", () => {
    it("preserves the existing attachment if replacement fails validation or DB update", async () => {
      const oldKey = `${REQUEST_ID}_keep.png`;
      await mem.storage.save(oldKey, VALID_PNG);
      txMock.requestAttachment.findFirst.mockResolvedValue({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "keep.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey: oldKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });

      // Invalid replacement rejected before touching existing file or DB
      await expect(
        replaceRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID, {
          fileName: "bad.png",
          mimeType: "image/png",
          contentBase64: Buffer.from("corrupted").toString("base64")
        })
      ).rejects.toMatchObject({ statusCode: 400, code: "INVALID_ATTACHMENT_CONTENT" });
      expect(mem.store.has(oldKey)).toBe(true);
      expect(txMock.requestAttachment.update).not.toHaveBeenCalled();

      // DB failure during replacement cleans up new file and keeps old file intact
      txMock.requestAttachment.update.mockRejectedValueOnce(new Error("Simulated DB error"));
      await expect(
        replaceRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID, {
          fileName: "valid-new.jpg",
          mimeType: "image/jpeg",
          contentBase64: VALID_JPEG.toString("base64")
        })
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_REPLACE_FAILED" });
      expect(mem.store.has(oldKey)).toBe(true);
      expect(mem.store.size).toBe(1);
    });

    it("cleans up already-written files if a subsequent file fails to save or DB fails", async () => {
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
      expect(txMock.requestAttachment.create).not.toHaveBeenCalled();
    });

    it("fails the delete transaction if storage deletion throws an I/O error", async () => {
      const storageKey = `${REQUEST_ID}_ioerr.png`;
      txMock.requestAttachment.findFirst.mockResolvedValueOnce({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "ioerr.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });
      txMock.requestAttachment.delete.mockResolvedValueOnce({ id: ATTACHMENT_ID });

      setAttachmentStorage({
        async save() {},
        async read() {
          return Buffer.alloc(0);
        },
        async delete() {
          throw new Error("Disk I/O error");
        }
      });

      await expect(
        deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_DELETE_FAILED" });
    });
  });

  describe("5. Private Supabase Storage Adapter", () => {
    function createMockSupabaseStorageClient() {
      const objects = new Map<string, { buffer: Buffer; contentType?: string | undefined }>();
      let bucketExists = false;
      let bucketIsPublic = false;

      const upload = vi.fn(
        async (
          key: string,
          body: Buffer,
          opts?: { contentType?: string; upsert?: boolean; cacheControl?: string }
        ) => {
          if (!bucketExists) {
            return { data: null, error: { message: "Bucket not found", statusCode: "404" } };
          }
          if (!opts?.upsert && objects.has(key)) {
            return { data: null, error: { message: "The resource already exists" } };
          }
          objects.set(key, { buffer: Buffer.from(body), contentType: opts?.contentType });
          return { data: { path: key }, error: null };
        }
      );

      const download = vi.fn(async (key: string) => {
        const found = objects.get(key);
        if (!found) {
          return { data: null, error: { message: "Object not found" } };
        }
        return {
          data: new Blob([new Uint8Array(found.buffer)], {
            type: found.contentType ?? "application/octet-stream"
          }),
          error: null
        };
      });

      const remove = vi.fn(async (keys: string[]) => {
        for (const key of keys) {
          objects.delete(key);
        }
        return { data: keys.map((name) => ({ name })), error: null };
      });

      const getBucket = vi.fn(async (name: string) => {
        if (!bucketExists) {
          return {
            data: null,
            error: { message: "Bucket not found", statusCode: "404" }
          };
        }
        return {
          data: { id: name, name, public: bucketIsPublic },
          error: null
        };
      });

      const createBucket = vi.fn(
        async (
          name: string,
          opts: {
            public: boolean;
            fileSizeLimit?: number;
            allowedMimeTypes?: string[];
          }
        ) => {
          bucketExists = true;
          bucketIsPublic = opts.public;
          return { data: { name }, error: null };
        }
      );

      const from = vi.fn(() => ({ upload, download, remove }));

      const client = {
        storage: { getBucket, createBucket, from }
      };

      return {
        rawClient: client,
        objects,
        setBucketState(exists: boolean, isPublic: boolean) {
          bucketExists = exists;
          bucketIsPublic = isPublic;
        },
        mocks: { getBucket, createBucket, from, upload, download, remove }
      };
    }

    it("auto-provisions a private Supabase bucket with 5MB/MIME constraints, uploads sanitized images, reads back bytes, and deletes cleanly", async () => {
      const mock = createMockSupabaseStorageClient();
      const supabaseStorage = createSupabaseAttachmentStorage({
        bucketName: "request-attachments",
        getClient: () => mock.rawClient as never
      });

      setAttachmentStorage(supabaseStorage);

      const uploaded = await uploadRequestAttachments(ownerStudent, REQUEST_ID, [
        {
          fileName: "evidence.png",
          mimeType: "image/png",
          contentBase64: VALID_PNG.toString("base64")
        }
      ]);

      expect(uploaded).toHaveLength(1);
      expect(uploaded[0]!.url).toBe(
        `/api/v1/requests/${REQUEST_ID}/attachments/${uploaded[0]!.id}`
      );

      // Bucket auto-provisioned privately with matching size and MIME restrictions
      expect(mock.mocks.createBucket).toHaveBeenCalledTimes(1);
      expect(mock.mocks.createBucket).toHaveBeenCalledWith("request-attachments", {
        public: false,
        fileSizeLimit: MAX_ATTACHMENT_SIZE_BYTES,
        allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"]
      });

      // Upload used verified canonical MIME, upsert: false, private cacheControl
      expect(mock.mocks.from).toHaveBeenCalledWith("request-attachments");
      expect(mock.mocks.upload).toHaveBeenCalledTimes(1);
      const [storedKey, storedBuf, uploadOpts] = mock.mocks.upload.mock.calls[0]!;
      expect(storedKey).toMatch(new RegExp(`^${REQUEST_ID}_.+\\.png$`));
      expect(Buffer.isBuffer(storedBuf)).toBe(true);
      expect(uploadOpts).toEqual({
        contentType: "image/png",
        upsert: false,
        cacheControl: "private, no-store"
      });

      // Read back through adapter
      const downloaded = await supabaseStorage.read(storedKey);
      expect(downloaded.equals(storedBuf)).toBe(true);

      // Delete through adapter
      await supabaseStorage.delete(storedKey);
      expect(mock.mocks.remove).toHaveBeenCalledWith([storedKey]);
      expect(mock.objects.size).toBe(0);
    });

    it("refuses to upload if the configured Supabase bucket is public", async () => {
      const mock = createMockSupabaseStorageClient();
      mock.setBucketState(true, true);

      const supabaseStorage = createSupabaseAttachmentStorage({
        bucketName: "request-attachments",
        getClient: () => mock.rawClient as never
      });
      setAttachmentStorage(supabaseStorage);

      await expect(
        uploadRequestAttachments(ownerStudent, REQUEST_ID, [
          {
            fileName: "evidence.png",
            mimeType: "image/png",
            contentBase64: VALID_PNG.toString("base64")
          }
        ])
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_UPLOAD_FAILED" });

      expect(mock.mocks.upload).not.toHaveBeenCalled();
    });

    it("propagates Supabase delete errors so the DB delete transaction rolls back", async () => {
      const mock = createMockSupabaseStorageClient();
      mock.setBucketState(true, false);
      mock.mocks.remove.mockResolvedValueOnce({
        data: [],
        error: { message: "Storage outage" }
      } as never);

      const supabaseStorage = createSupabaseAttachmentStorage({
        bucketName: "request-attachments",
        getClient: () => mock.rawClient as never
      });
      setAttachmentStorage(supabaseStorage);

      const storageKey = `${REQUEST_ID}_del_fail.png`;
      txMock.requestAttachment.findFirst.mockResolvedValueOnce({
        id: ATTACHMENT_ID,
        requestId: REQUEST_ID,
        uploaderId: OWNER_ID,
        originalName: "del_fail.png",
        mimeType: "image/png",
        sizeBytes: VALID_PNG.length,
        storageKey,
        createdAt: new Date("2026-12-10T10:00:00.000Z")
      });
      txMock.requestAttachment.delete.mockResolvedValueOnce({ id: ATTACHMENT_ID });

      await expect(
        deleteRequestAttachment(ownerStudent, REQUEST_ID, ATTACHMENT_ID)
      ).rejects.toMatchObject({ statusCode: 500, code: "ATTACHMENT_DELETE_FAILED" });
    });
  });
});
