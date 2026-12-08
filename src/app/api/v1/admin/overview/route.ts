import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(
  async () => {
    const [
      totalUsers,
      flaggedUsers,
      totalItems,
      totalMatches,
      openReports,
      escalatedVerifications,
      completedRecoveries,
      users,
      reports,
      categories,
      auditLogs,
      recentJobs,
    ] = await Promise.all([
      prisma.user.count({ where: { status: { not: "DELETED" } } }),
      prisma.user.count({ where: { status: { in: ["FLAGGED", "SUSPENDED"] } } }),
      prisma.item.count({ where: { status: { not: "REMOVED" } } }),
      prisma.match.count(),
      prisma.report.count({ where: { status: { in: ["OPEN", "INVESTIGATING"] } } }),
      prisma.verificationRequest.count({ where: { status: "ESCALATED" } }),
      prisma.recovery.count({ where: { status: "RECOVERY_COMPLETED" } }),
      prisma.user.findMany({
        where: { status: { not: "DELETED" } },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          status: true,
          emailVerified: true,
          createdAt: true,
          _count: { select: { items: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.report.findMany({
        include: {
          reporter: { select: { id: true, name: true, email: true } },
          targetItem: { select: { id: true, title: true } },
          targetRecovery: { select: { id: true, status: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 30,
      }),
      prisma.itemCategory.findMany({
        orderBy: { sortOrder: "asc" },
        include: { _count: { select: { items: true } } },
      }),
      prisma.auditLog.findMany({
        orderBy: { createdAt: "desc" },
        take: 40,
        include: {
          actor: { select: { id: true, name: true, email: true } },
        },
      }),
      prisma.backgroundJob.findMany({
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

    return NextResponse.json({
      metrics: {
        totalUsers,
        flaggedUsers,
        totalItems,
        totalMatches,
        openReports,
        escalatedVerifications,
        completedRecoveries,
      },
      users,
      reports,
      categories,
      auditLogs,
      recentJobs,
    });
  },
  { requireAdmin: true }
);
