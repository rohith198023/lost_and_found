import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler<{ id: string }>(
  async (_req, ctx, params) => {
    const recovery = await prisma.recovery.findUnique({
      where: { id: params.id },
      include: {
        lostItem: {
          select: {
            id: true,
            title: true,
            description: true,
            locationDescription: true,
            images: { take: 2, select: { url: true } },
          },
        },
        foundItem: {
          select: {
            id: true,
            title: true,
            description: true,
            locationDescription: true,
            storageInfo: true,
            images: { take: 2, select: { url: true } },
          },
        },
        claimant: { select: { id: true, name: true } },
        finder: { select: { id: true, name: true } },
        match: {
          select: {
            id: true,
            confidenceScore: true,
            categoryTier: true,
            explanation: true,
          },
        },
        conversation: { select: { id: true } },
      },
    });

    if (!recovery) {
      throw new NotFoundError("Recovery record not found.");
    }

    const isAuthorized =
      ctx.user!.role === "ADMIN" ||
      recovery.claimantId === ctx.user!.id ||
      recovery.finderId === ctx.user!.id;

    if (!isAuthorized) {
      throw new ForbiddenError("You do not have access to this recovery.");
    }

    return NextResponse.json({ recovery });
  },
  { requireAuth: true }
);
