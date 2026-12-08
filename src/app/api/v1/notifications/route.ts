import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(
  async (_req, ctx) => {
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: ctx.user!.id, channelInApp: true },
        orderBy: { createdAt: "desc" },
        take: 40,
      }),
      prisma.notification.count({
        where: { userId: ctx.user!.id, channelInApp: true, isRead: false },
      }),
    ]);

    return NextResponse.json({ notifications, unreadCount });
  },
  { requireAuth: true }
);

export const POST = withApiHandler(
  async (_req, ctx) => {
    await prisma.notification.updateMany({
      where: { userId: ctx.user!.id, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return NextResponse.json({ markedAllRead: true });
  },
  { requireAuth: true }
);
