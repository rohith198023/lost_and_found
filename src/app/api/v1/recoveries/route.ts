import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(
  async (_req, ctx) => {
    const where =
      ctx.user!.role === "ADMIN"
        ? {}
        : {
            OR: [
              { claimantId: ctx.user!.id },
              { finderId: ctx.user!.id },
            ],
          };

    const recoveries = await prisma.recovery.findMany({
      where,
      include: {
        lostItem: {
          select: { id: true, title: true, locationDescription: true },
        },
        foundItem: {
          select: { id: true, title: true, locationDescription: true },
        },
        claimant: { select: { id: true, name: true } },
        finder: { select: { id: true, name: true } },
        match: { select: { id: true, confidenceScore: true, categoryTier: true } },
        conversation: { select: { id: true } },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ recoveries });
  },
  { requireAuth: true }
);
