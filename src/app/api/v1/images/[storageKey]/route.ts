import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { withApiHandler } from "@/server/middleware/api-handler";
import { storageProvider } from "@/server/integrations/storage-provider";

export const GET = withApiHandler<{ storageKey: string }>(
  async (_req, ctx, params) => {
    const record = await prisma.itemImage.findUnique({
      where: { storageKey: params.storageKey },
      select: {
        mimeType: true,
        storageKey: true,
        item: {
          select: {
            visibility: true,
            ownerId: true,
            status: true,
          },
        },
      },
    });

    if (!record || record.item.status === "REMOVED") {
      throw new NotFoundError("Image not found.");
    }

    const isPublic = record.item.visibility === "PUBLIC";
    const isAuthorized =
      isPublic ||
      ctx.user?.role === "ADMIN" ||
      (ctx.user && ctx.user.id === record.item.ownerId);

    if (!isAuthorized) {
      throw new ForbiddenError("You do not have permission to view this image.");
    }

    const buffer = await storageProvider.readImage(record.storageKey);
    if (!buffer) {
      throw new NotFoundError("Image file missing.");
    }

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": record.mimeType,
        "Cache-Control": isPublic
          ? "public, max-age=86400, immutable"
          : "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
);
