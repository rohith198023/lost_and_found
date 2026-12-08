import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import { updateItemSchema } from "@/lib/validation/item";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import {
  enrichItemWithAIAndRunMatching,
  getItemById,
  toPublicItemView,
} from "@/server/modules/items/item.service";

export const GET = withApiHandler<{ id: string }>(async (_req, ctx, params) => {
  const item = await getItemById(
    params.id,
    ctx.user?.id ?? null,
    ctx.user?.role ?? null
  );
  return NextResponse.json({ item });
});

export const PATCH = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const existing = await prisma.item.findUnique({
      where: { id: params.id },
      select: { id: true, ownerId: true, status: true },
    });

    if (!existing || existing.status === "REMOVED") {
      throw new NotFoundError("Item not found.");
    }

    if (existing.ownerId !== ctx.user!.id && ctx.user!.role !== "ADMIN") {
      throw new ForbiddenError("You can only edit your own item reports.");
    }

    const body = await req.json();
    const parsed = updateItemSchema.parse(body);

    const updated = await prisma.item.update({
      where: { id: params.id },
      data: {
        ...(parsed.title !== undefined ? { title: parsed.title } : {}),
        ...(parsed.description !== undefined
          ? { description: parsed.description }
          : {}),
        ...(parsed.privateDetails !== undefined
          ? { privateDetails: parsed.privateDetails }
          : {}),
        ...(parsed.brand !== undefined ? { brand: parsed.brand } : {}),
        ...(parsed.model !== undefined ? { model: parsed.model } : {}),
        ...(parsed.color !== undefined ? { color: parsed.color } : {}),
        ...(parsed.distinguishingFeatures !== undefined
          ? { distinguishingFeatures: parsed.distinguishingFeatures }
          : {}),
        ...(parsed.locationDescription !== undefined
          ? { locationDescription: parsed.locationDescription }
          : {}),
        ...(parsed.eventAt !== undefined
          ? { eventAt: new Date(parsed.eventAt) }
          : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      },
      include: {
        owner: { select: { name: true } },
        category: { select: { name: true, slug: true } },
        images: true,
        attributes: true,
        location: { select: { city: true, state: true, country: true } },
      },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: ctx.user!.role === "ADMIN" ? "ADMIN" : "USER",
      action: "ITEM_UPDATED",
      entityType: "Item",
      entityId: updated.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });

    // Recalculate AI & matches on item update
    void enrichItemWithAIAndRunMatching(updated.id, ctx.correlationId);

    return NextResponse.json({ item: toPublicItemView(updated, true) });
  },
  { requireAuth: true }
);

export const DELETE = withApiHandler<{ id: string }>(
  async (_req, ctx, params) => {
    const existing = await prisma.item.findUnique({
      where: { id: params.id },
      select: { id: true, ownerId: true, status: true },
    });

    if (!existing || existing.status === "REMOVED") {
      throw new NotFoundError("Item not found.");
    }

    if (existing.ownerId !== ctx.user!.id && ctx.user!.role !== "ADMIN") {
      throw new ForbiddenError("You can only remove your own item reports.");
    }

    await prisma.item.update({
      where: { id: params.id },
      data: { status: "REMOVED", visibility: "ADMIN_ONLY" },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: ctx.user!.role === "ADMIN" ? "ADMIN" : "USER",
      action: "ITEM_REMOVED",
      entityType: "Item",
      entityId: params.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });

    return NextResponse.json({ removed: true });
  },
  { requireAuth: true }
);
