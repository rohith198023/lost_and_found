import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(async (_req, ctx) => {
  const [
    activeLostCount,
    activeFoundCount,
    totalMatchesCount,
    recoveredCount,
    categoriesBreakdown,
  ] = await Promise.all([
    prisma.item.count({
      where: { itemType: "LOST", status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] } },
    }),
    prisma.item.count({
      where: { itemType: "FOUND", status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] } },
    }),
    prisma.match.count({
      where: { status: { not: "DISMISSED" } },
    }),
    prisma.recovery.count({
      where: { status: "RECOVERY_COMPLETED" },
    }),
    prisma.itemCategory.findMany({
      where: { isActive: true },
      select: {
        id: true,
        name: true,
        _count: { select: { items: true } },
      },
      orderBy: { sortOrder: "asc" },
    }),
  ]);

  if (!ctx.user) {
    return NextResponse.json({
      publicStats: {
        activeLostCount,
        activeFoundCount,
        totalMatchesCount,
        recoveredCount,
        categoriesBreakdown: categoriesBreakdown.map((c) => ({
          id: c.id,
          name: c.name,
          count: c._count.items,
        })),
      },
    });
  }

  const [
    userLostCount,
    userFoundCount,
    userMatchesCount,
    userPendingVerifications,
    userRecoveriesCount,
    recentActivity,
    topMatches,
  ] = await Promise.all([
    prisma.item.count({
      where: { ownerId: ctx.user.id, itemType: "LOST", status: { not: "REMOVED" } },
    }),
    prisma.item.count({
      where: { ownerId: ctx.user.id, itemType: "FOUND", status: { not: "REMOVED" } },
    }),
    prisma.match.count({
      where: {
        status: { not: "DISMISSED" },
        OR: [
          { lostItem: { ownerId: ctx.user.id } },
          { foundItem: { ownerId: ctx.user.id } },
        ],
      },
    }),
    prisma.verificationRequest.count({
      where: {
        status: { in: ["AWAITING_ANSWERS", "SUBMITTED", "AI_RECOMMENDED_PASS", "ESCALATED"] },
        OR: [{ claimantId: ctx.user.id }, { finderId: ctx.user.id }],
      },
    }),
    prisma.recovery.count({
      where: {
        OR: [{ claimantId: ctx.user.id }, { finderId: ctx.user.id }],
      },
    }),
    prisma.auditLog.findMany({
      where: { actorId: ctx.user.id },
      orderBy: { createdAt: "desc" },
      take: 8,
      select: {
        id: true,
        action: true,
        entityType: true,
        createdAt: true,
      },
    }),
    prisma.match.findMany({
      where: {
        status: { not: "DISMISSED" },
        OR: [
          { lostItem: { ownerId: ctx.user.id } },
          { foundItem: { ownerId: ctx.user.id } },
        ],
      },
      include: {
        lostItem: { select: { id: true, title: true, locationDescription: true } },
        foundItem: { select: { id: true, title: true, locationDescription: true } },
      },
      orderBy: { confidenceScore: "desc" },
      take: 5,
    }),
  ]);

  return NextResponse.json({
    publicStats: {
      activeLostCount,
      activeFoundCount,
      totalMatchesCount,
      recoveredCount,
      categoriesBreakdown: categoriesBreakdown.map((c) => ({
        id: c.id,
        name: c.name,
        count: c._count.items,
      })),
    },
    userStats: {
      userLostCount,
      userFoundCount,
      userMatchesCount,
      userPendingVerifications,
      userRecoveriesCount,
      recentActivity,
      topMatches,
    },
  });
});
