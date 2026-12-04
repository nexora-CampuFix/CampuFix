import { AuditLog, Prisma } from "@prisma/client";

export interface AuditActorDto {
  id: string;
  email: string;
  displayName: string;
}

export interface AuditLogDto {
  id: string;
  actorUserId: string | null;
  actor?: AuditActorDto | null;
  action: string;
  targetType: string;
  targetId: string | null;
  metadata: Prisma.JsonValue | null;
  createdAt: string;
}

export type AuditLogWithOptionalActor = AuditLog & {
  actor?: {
    id: string;
    email: string;
    displayName: string;
  } | null;
};

export function toAuditLogDto(record: AuditLogWithOptionalActor): AuditLogDto {
  return {
    id: record.id,
    actorUserId: record.actorUserId,
    ...(record.actor !== undefined
      ? {
          actor: record.actor
            ? {
                id: record.actor.id,
                email: record.actor.email,
                displayName: record.actor.displayName
              }
            : null
        }
      : {}),
    action: record.action,
    targetType: record.targetType,
    targetId: record.targetId,
    metadata: record.metadata,
    createdAt: record.createdAt.toISOString()
  };
}

