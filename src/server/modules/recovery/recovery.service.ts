import { prisma } from "@/lib/database/prisma";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utilities/errors";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createNotification } from "@/server/modules/notifications/notification.service";

export async function scheduleHandover(
  recoveryId: string,
  actorId: string,
  input: {
    handoverLocation: string;
    handoverAt: string;
    handoverNotes?: string;
  },
  correlationId: string
) {
  const recovery = await prisma.recovery.findUnique({
    where: { id: recoveryId },
    include: { foundItem: true, conversation: true },
  });

  if (!recovery) {
    throw new NotFoundError("Recovery record not found.");
  }

  if (recovery.claimantId !== actorId && recovery.finderId !== actorId) {
    throw new ForbiddenError("You are not a participant in this recovery.");
  }

  if (
    recovery.status === "RECOVERY_COMPLETED" ||
    recovery.status === "CANCELLED"
  ) {
    throw new ConflictError("Cannot schedule handover for a closed recovery.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.recovery.update({
      where: { id: recoveryId },
      data: {
        status: "HANDOVER_SCHEDULED",
        handoverLocation: input.handoverLocation,
        handoverAt: new Date(input.handoverAt),
        handoverNotes: input.handoverNotes ?? null,
      },
    });

    const conv =
      recovery.conversation ??
      (await tx.conversation.create({ data: { recoveryId } }));

    await tx.message.create({
      data: {
        conversationId: conv.id,
        senderId: actorId,
        isSystem: true,
        body: `Handover proposed at "${input.handoverLocation}" for ${new Date(input.handoverAt).toUTCString()}.`,
      },
    });

    return rec;
  });

  const otherPartyId =
    actorId === recovery.claimantId ? recovery.finderId : recovery.claimantId;

  await recordAuditLog({
    actorId,
    actorType: "USER",
    action: "HANDOVER_SCHEDULED",
    entityType: "Recovery",
    entityId: recoveryId,
    correlationId,
    metadata: {
      handoverLocation: input.handoverLocation,
      handoverAt: input.handoverAt,
    },
  });

  await createNotification({
    userId: otherPartyId,
    type: "HANDOVER_SCHEDULED",
    title: "Handover scheduled",
    message: `A handover for "${recovery.foundItem.title}" was scheduled at ${input.handoverLocation}.`,
    linkUrl: `/recoveries/${recoveryId}`,
  });

  return updated;
}

export async function confirmHandover(
  recoveryId: string,
  actorId: string,
  correlationId: string
) {
  const recovery = await prisma.recovery.findUnique({
    where: { id: recoveryId },
    include: { foundItem: true, conversation: true },
  });

  if (!recovery) {
    throw new NotFoundError("Recovery record not found.");
  }

  const isClaimant = recovery.claimantId === actorId;
  const isFinder = recovery.finderId === actorId;
  if (!isClaimant && !isFinder) {
    throw new ForbiddenError("You are not a participant in this recovery.");
  }

  if (
    recovery.status !== "OWNERSHIP_CONFIRMED" &&
    recovery.status !== "HANDOVER_SCHEDULED"
  ) {
    throw new ConflictError(
      "Handover can only be confirmed after ownership is confirmed and before recovery is closed."
    );
  }

  const now = new Date();
  const claimantConfirmedAt = isClaimant ? now : recovery.claimantConfirmedAt;
  const finderConfirmedAt = isFinder ? now : recovery.finderConfirmedAt;
  const bothConfirmed = Boolean(claimantConfirmedAt && finderConfirmedAt);

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.recovery.update({
      where: { id: recoveryId },
      data: {
        claimantConfirmedAt,
        finderConfirmedAt,
        ...(bothConfirmed
          ? { status: "RECOVERY_COMPLETED", completedAt: now }
          : {}),
      },
    });

    if (bothConfirmed) {
      await tx.match.update({
        where: { id: recovery.matchId },
        data: { status: "RECOVERED" },
      });
      await tx.item.updateMany({
        where: { id: { in: [recovery.lostItemId, recovery.foundItemId] } },
        data: { status: "RECOVERED" },
      });
    }

    if (recovery.conversation) {
      await tx.message.create({
        data: {
          conversationId: recovery.conversation.id,
          senderId: actorId,
          isSystem: true,
          body: bothConfirmed
            ? "Both parties confirmed handover. Recovery is now completed!"
            : `${isClaimant ? "Claimant" : "Finder"} confirmed handover. Waiting for the other party to confirm.`,
        },
      });
    }

    return rec;
  });

  await recordAuditLog({
    actorId,
    actorType: "USER",
    action: bothConfirmed ? "RECOVERY_COMPLETED" : "HANDOVER_PARTY_CONFIRMED",
    entityType: "Recovery",
    entityId: recoveryId,
    correlationId,
  });

  const otherPartyId = isClaimant ? recovery.finderId : recovery.claimantId;
  await createNotification({
    userId: otherPartyId,
    type: "RECOVERY_COMPLETED",
    title: bothConfirmed
      ? "Recovery completed!"
      : "Other party confirmed handover",
    message: bothConfirmed
      ? `Recovery for "${recovery.foundItem.title}" is officially complete.`
      : `Please confirm handover for "${recovery.foundItem.title}" to complete recovery.`,
    linkUrl: `/recoveries/${recoveryId}`,
  });

  return updated;
}

export async function disputeRecovery(
  recoveryId: string,
  actorId: string,
  input: {
    reason: "OWNERSHIP_DISPUTE" | "FRAUD" | "HARASSMENT" | "OTHER";
    description: string;
  },
  correlationId: string
) {
  const recovery = await prisma.recovery.findUnique({
    where: { id: recoveryId },
    include: { foundItem: true },
  });

  if (!recovery) {
    throw new NotFoundError("Recovery record not found.");
  }

  if (recovery.claimantId !== actorId && recovery.finderId !== actorId) {
    throw new ForbiddenError("You are not a participant in this recovery.");
  }

  const updated = await prisma.$transaction(async (tx) => {
    const rec = await tx.recovery.update({
      where: { id: recoveryId },
      data: { status: "DISPUTED" },
    });

    await tx.match.update({
      where: { id: recovery.matchId },
      data: { status: "DISPUTED" },
    });

    await tx.report.create({
      data: {
        reporterId: actorId,
        targetRecoveryId: recoveryId,
        targetItemId: recovery.foundItemId,
        reason: input.reason,
        description: input.description,
        status: "OPEN",
      },
    });

    return rec;
  });

  await recordAuditLog({
    actorId,
    actorType: "USER",
    action: "RECOVERY_DISPUTED",
    entityType: "Recovery",
    entityId: recoveryId,
    correlationId,
    metadata: { reason: input.reason },
  });

  const admins = await prisma.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });

  await Promise.all(
    admins.map((admin) =>
      createNotification({
        userId: admin.id,
        type: "DISPUTE_CREATED",
        title: "Recovery dispute raised",
        message: `A dispute (${input.reason}) was raised on recovery for "${recovery.foundItem.title}".`,
        linkUrl: `/admin`,
      })
    )
  );

  return updated;
}
