import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { withApiHandler } from "@/server/middleware/api-handler";

export const PATCH = withApiHandler<{ id: string }>(
  async (_req, ctx, params) => {
    const notif = await prisma.notification.findUnique({
      where: { id: params.id },
      select: { id: true, userId: true },
    });

    if (!notif) {
      throw new NotFoundError("Notification not found.");
    }

    if (notif.userId !== ctx.user!.id) {
      throw new ForbiddenError("You can only mark your own notifications.");
    }

    const updated = await prisma.notification.update({
      where: { id: params.id },
      data: { isRead: true, readAt: new Date() },
    });

    return NextResponse.json({ notification: updated });
  },
  { requireAuth: true }
);
