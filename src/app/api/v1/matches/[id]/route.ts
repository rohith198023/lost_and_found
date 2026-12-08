import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

const patchMatchSchema = z.object({
  status: z.enum(["DISMISSED", "POTENTIAL"]),
});

export const PATCH = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const match = await prisma.match.findUnique({
      where: { id: params.id },
      include: {
        lostItem: { select: { ownerId: true } },
        foundItem: { select: { ownerId: true } },
      },
    });

    if (!match) {
      throw new NotFoundError("Match not found.");
    }

    const isParticipant =
      ctx.user!.role === "ADMIN" ||
      match.lostItem.ownerId === ctx.user!.id ||
      match.foundItem.ownerId === ctx.user!.id;

    if (!isParticipant) {
      throw new ForbiddenError("You are not authorized to update this match.");
    }

    const body = await req.json();
    const { status } = patchMatchSchema.parse(body);

    const updated = await prisma.match.update({
      where: { id: params.id },
      data: { status },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: ctx.user!.role === "ADMIN" ? "ADMIN" : "USER",
      action: `MATCH_${status}`,
      entityType: "Match",
      entityId: params.id,
      correlationId: ctx.correlationId,
    });

    return NextResponse.json({ match: updated });
  },
  { requireAuth: true }
);
