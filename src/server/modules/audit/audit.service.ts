import type { ActorType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { logger } from "@/lib/logging/logger";

export interface AuditLogInput {
  actorId?: string | null;
  actorType: ActorType;
  action: string;
  entityType: string;
  entityId: string;
  correlationId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        actorId: input.actorId ?? null,
        actorType: input.actorType,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        correlationId: input.correlationId ?? null,
        metadataJson: (input.metadata ?? {}) as Prisma.InputJsonValue,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (error) {
    logger.error("Failed to persist audit log", {
      module: "AuditService",
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
