import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma.js";
import { AuditLogDto, toAuditLogDto } from "./audit.dto.js";
import { ListAuditLogsQuery } from "./audit.schema.js";

const FORBIDDEN_METADATA_KEY_PATTERN =
  /password|passphrase|secret|token|authorization|cookie|api[_-]?key|service[_-]?role|private[_-]?key|invite[_-]?url|jwt/i;

/**
 * Recursively strips any secret/credential keys from audit metadata before storage.
 */
export function sanitizeAuditMetadata(
  metadata?: Record<string, unknown> | null
): Prisma.InputJsonObject | undefined {
  if (!metadata || typeof metadata !== "object") {
    return undefined;
  }

  const clean: Record<string, Prisma.InputJsonValue | null> = {};

  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEY_PATTERN.test(key)) {
      continue;
    }

    if (value === null || value === undefined) {
      clean[key] = null;
    } else if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      clean[key] = value;
    } else if (Array.isArray(value)) {
      clean[key] = value.map((item) => {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          return sanitizeAuditMetadata(item as Record<string, unknown>) ?? {};
        }
        return (item as Prisma.InputJsonValue) ?? null;
      });
    } else if (typeof value === "object") {
      clean[key] = sanitizeAuditMetadata(value as Record<string, unknown>) ?? {};
    }
  }

  return clean as Prisma.InputJsonObject;
}

export interface CreateAuditLogInput {
  actorUserId: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown> | null;
}

export async function recordAuditLog(input: CreateAuditLogInput): Promise<AuditLogDto> {
  const sanitized = sanitizeAuditMetadata(input.metadata);
  const created = await prisma.auditLog.create({
    data: {
      actorUserId: input.actorUserId,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId ?? null,
      ...(sanitized !== undefined ? { metadata: sanitized } : {})
    }
  });
  return toAuditLogDto(created);
}

export interface PaginatedAuditLogsResult {
  auditLogs: AuditLogDto[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export async function listAuditLogs(
  query: ListAuditLogsQuery
): Promise<PaginatedAuditLogsResult> {
  const where: Prisma.AuditLogWhereInput = {};

  if (query.action) {
    where.action = query.action;
  }
  if (query.targetType) {
    where.targetType = query.targetType;
  }
  if (query.targetId) {
    where.targetId = query.targetId;
  }
  if (query.actorUserId) {
    where.actorUserId = query.actorUserId;
  }

  const skip = (query.page - 1) * query.limit;

  const [rows, total] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      select: {
        id: true,
        actorUserId: true,
        actor: {
          select: {
            id: true,
            email: true,
            displayName: true
          }
        },
        action: true,
        targetType: true,
        targetId: true,
        metadata: true,
        createdAt: true
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit
    }),
    prisma.auditLog.count({ where })
  ]);

  return {
    auditLogs: rows.map(toAuditLogDto),
    meta: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit))
    }
  };
}

