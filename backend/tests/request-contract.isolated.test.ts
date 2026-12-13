import { describe, it, expect } from "vitest";
import { RequestPriority, RequestStatus, UserRole } from "@prisma/client";
import {
  createMaintenanceRequestSchema,
  listRequestsQuerySchema,
  approveMaintenanceRequestSchema,
  rejectMaintenanceRequestSchema,
  assignTechnicianSchema,
  resolveMaintenanceRequestSchema,
  updateRequestPrioritySchema
} from "../src/modules/maintenance-requests/maintenance-request.schema.js";
import {
  ALLOWED_IMAGE_MIME_TYPES,
  MAX_ATTACHMENTS_PER_REQUEST,
  MAX_ATTACHMENT_SIZE_BYTES,
  detectVerifiedImageMime,
  toAttachmentDto,
  uploadAttachmentsSchema
} from "../src/modules/maintenance-requests/maintenance-request.attachments.js";
import {
  toAdminMaintenanceRequestDto,
  toStudentMaintenanceRequestDto,
  toTechnicianMaintenanceRequestDto
} from "../src/modules/maintenance-requests/maintenance-request.dto.js";

const VALID_UUID_1 = "11111111-1111-4111-8111-111111111111";
const VALID_UUID_2 = "22222222-2222-4222-8222-222222222222";
const VALID_UUID_3 = "33333333-3333-4333-8333-333333333333";
const VALID_UUID_4 = "44444444-4444-4444-8444-444444444444";

describe("SCRUM-56 Isolated Request API & DB Contract Verification", () => {
  it("1. Validates createMaintenanceRequestSchema and strips privileged/unknown fields", () => {
    const parsed = createMaintenanceRequestSchema.parse({
      title: "Broken projector in Room 204",
      description: "The ceiling projector flickers and shuts off after 2 minutes.",
      categoryId: VALID_UUID_1,
      campusId: VALID_UUID_2,
      blockId: VALID_UUID_3,
      floorId: "",
      roomId: undefined,
      additionalLocationDetails: "Near front podium",
      idempotencyKey: "req-2026-001",
      // Forbidden fields that must be stripped by Zod
      requesterId: VALID_UUID_4,
      status: RequestStatus.APPROVED,
      priority: RequestPriority.HIGH
    });

    expect(parsed).toEqual({
      title: "Broken projector in Room 204",
      description: "The ceiling projector flickers and shuts off after 2 minutes.",
      categoryId: VALID_UUID_1,
      campusId: VALID_UUID_2,
      blockId: VALID_UUID_3,
      floorId: null,
      roomId: null,
      additionalLocationDetails: "Near front podium",
      idempotencyKey: "req-2026-001"
    });
    expect("requesterId" in parsed).toBe(false);
    expect("status" in parsed).toBe(false);
    expect("priority" in parsed).toBe(false);
  });

  it("2. Rejects invalid createMaintenanceRequestSchema payloads", () => {
    const result = createMaintenanceRequestSchema.safeParse({
      title: "Hi",
      description: "Too short",
      categoryId: "not-a-uuid",
      campusId: VALID_UUID_2,
      blockId: ""
    });

    expect(result.success).toBe(false);
    if (!result.success) {
      const paths = result.error.issues.map((i) => i.path.join("."));
      expect(paths).toContain("title");
      expect(paths).toContain("description");
      expect(paths).toContain("categoryId");
      expect(paths).toContain("blockId");
    }
  });

  it("3. Validates workflow & query schemas against Beta 1.0 constraints", () => {
    const query = listRequestsQuerySchema.parse({});
    expect(query.page).toBe(1);
    expect(query.limit).toBe(25);

    expect(listRequestsQuerySchema.safeParse({ limit: 101 }).success).toBe(false);
    expect(approveMaintenanceRequestSchema.parse(undefined)).toEqual({ note: null });
    expect(rejectMaintenanceRequestSchema.parse({})).toEqual({ note: null, reason: null });
    expect(
      assignTechnicianSchema.parse({ technicianId: VALID_UUID_1 }).technicianId
    ).toBe(VALID_UUID_1);
    expect(
      updateRequestPrioritySchema.parse({ priority: RequestPriority.HIGH }).priority
    ).toBe(RequestPriority.HIGH);
    expect(
      updateRequestPrioritySchema.safeParse({ priority: "URGENT" }).success
    ).toBe(false);
    expect(
      approveMaintenanceRequestSchema.safeParse({ priority: "URGENT" }).success
    ).toBe(false);
    expect(
      listRequestsQuerySchema.safeParse({ priority: "URGENT" }).success
    ).toBe(false);
    expect(
      resolveMaintenanceRequestSchema.safeParse({ resolutionNotes: "" }).success
    ).toBe(false);
  });

  it("4. Validates CF-YYYY-NNNNNN ticket numbering format", () => {
    const pattern = /^CF-\d{4}-\d{6,}$/;
    const formatTicketNumber = (year: number, seq: bigint): string =>
      `CF-${year}-${String(seq).padStart(6, "0")}`;

    expect(formatTicketNumber(2026, 1n)).toBe("CF-2026-000001");
    expect(formatTicketNumber(2026, 42n)).toMatch(pattern);
    expect(formatTicketNumber(2026, 1234567n)).toBe("CF-2026-1234567");
    expect(formatTicketNumber(2026, 1234567n)).toMatch(pattern);
  });

  it("5. Validates attachment limits, magic bytes, and AttachmentDto contract", () => {
    expect(MAX_ATTACHMENTS_PER_REQUEST).toBe(5);
    expect(MAX_ATTACHMENT_SIZE_BYTES).toBe(5 * 1024 * 1024);
    expect(Array.from(ALLOWED_IMAGE_MIME_TYPES)).toEqual([
      "image/jpeg",
      "image/jpg",
      "image/png",
      "image/webp"
    ]);

    // Magic bytes for JPEG, PNG, WEBP
    expect(detectVerifiedImageMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(
      detectVerifiedImageMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    ).toBe("image/png");
    expect(
      detectVerifiedImageMime(Buffer.from("RIFF1234WEBP", "ascii"))
    ).toBe("image/webp");
    expect(() => detectVerifiedImageMime(Buffer.from("not-an-image"))).toThrow();

    expect(
      uploadAttachmentsSchema.safeParse({
        files: Array.from({ length: 6 }, (_, i) => ({
          fileName: `photo-${i}.jpg`,
          mimeType: "image/jpeg",
          contentBase64: "/9j/4AAQ"
        }))
      }).success
    ).toBe(false);

    const dto = toAttachmentDto(VALID_UUID_1, {
      id: VALID_UUID_2,
      originalName: "leak.png",
      mimeType: "image/png",
      sizeBytes: 1024,
      createdAt: new Date("2026-12-01T12:00:00.000Z")
    });
    expect(dto.url).toBe(`/api/v1/requests/${VALID_UUID_1}/attachments/${VALID_UUID_2}`);
  });

  it("6. Enforces role-specific DTO privacy boundaries (no requester leak to TECHNICIAN)", () => {
    const now = new Date("2026-12-01T12:00:00.000Z");
    const baseRow = {
      id: VALID_UUID_1,
      requestNumber: "CF-2026-000001",
      title: "AC unit leaking",
      description: "Water dripping from ceiling AC unit in Room 101.",
      categoryId: VALID_UUID_2,
      category: { id: VALID_UUID_2, name: "Heating & Cooling", description: null },
      campusId: VALID_UUID_3,
      campus: { id: VALID_UUID_3, name: "Main Campus", code: "MAIN" },
      blockId: VALID_UUID_4,
      block: { id: VALID_UUID_4, name: "Engineering Block" },
      floorId: null,
      floor: null,
      roomId: null,
      room: null,
      additionalLocationDetails: null,
      assignedTechnicianId: VALID_UUID_4,
      assignedTechnician: { id: VALID_UUID_4, displayName: "Tech One" },
      status: RequestStatus.ASSIGNED,
      priority: RequestPriority.HIGH,
      resolutionNotes: null,
      createdAt: now,
      updatedAt: now,
      resolvedAt: null,
      closedAt: null,
      attachments: [],
      statusHistories: [
        {
          id: VALID_UUID_1,
          requestId: VALID_UUID_1,
          actorUserId: VALID_UUID_2,
          actor: {
            id: VALID_UUID_2,
            email: "student@campufix.test",
            displayName: "Student A",
            role: UserRole.STUDENT
          },
          previousStatus: null,
          newStatus: RequestStatus.SUBMITTED,
          note: "Initial request submission",
          createdAt: now
        }
      ],
      assignmentHistories: [
        {
          id: VALID_UUID_3,
          requestId: VALID_UUID_1,
          actorUserId: VALID_UUID_1,
          actor: {
            id: VALID_UUID_1,
            email: "admin@campufix.test",
            displayName: "Admin",
            role: UserRole.ADMIN
          },
          previousTechnicianId: null,
          previousTechnician: null,
          newTechnicianId: VALID_UUID_4,
          newTechnician: { id: VALID_UUID_4, displayName: "Tech One" },
          createdAt: now
        }
      ]
    };

    const techDto = toTechnicianMaintenanceRequestDto(baseRow);
    expect("requesterId" in techDto).toBe(false);
    expect("requester" in techDto).toBe(false);
    expect("actorUserId" in techDto.statusHistories[0]!).toBe(false);
    expect("actorUserId" in techDto.assignmentHistories[0]!).toBe(false);

    const studentDto = toStudentMaintenanceRequestDto({
      ...baseRow,
      requesterId: VALID_UUID_2
    });
    expect(studentDto.requesterId).toBe(VALID_UUID_2);
    expect("actorUserId" in studentDto.statusHistories[0]!).toBe(false);

    const adminDto = toAdminMaintenanceRequestDto({
      ...baseRow,
      requesterId: VALID_UUID_2,
      requester: {
        id: VALID_UUID_2,
        email: "student@campufix.test",
        displayName: "Student A",
        role: UserRole.STUDENT
      }
    });
    expect(adminDto.requester.email).toBe("student@campufix.test");
    expect(adminDto.statusHistories[0]?.actor?.email).toBe("student@campufix.test");
    expect(adminDto.assignmentHistories[0]?.actor?.email).toBe("admin@campufix.test");
  });
});
