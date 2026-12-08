import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { withApiHandler } from "@/server/middleware/api-handler";
import { runMatchingForItem } from "@/server/modules/matching/matching.service";

const runSchema = z.object({
  itemId: z.string().trim().min(1),
});

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const { itemId } = runSchema.parse(body);

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      select: { id: true, ownerId: true },
    });

    if (!item) {
      throw new NotFoundError("Item not found.");
    }

    if (item.ownerId !== ctx.user!.id && ctx.user!.role !== "ADMIN") {
      throw new ForbiddenError("You can only run matching on your own items.");
    }

    const result = await runMatchingForItem(itemId, ctx.correlationId);
    return NextResponse.json(result);
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "matching-run", limit: 15, windowMs: 60_000 },
  }
);
