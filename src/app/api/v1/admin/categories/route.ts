import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { categorySchema } from "@/lib/validation/admin";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const parsed = categorySchema.parse(body);

    const category = await prisma.itemCategory.create({
      data: {
        slug: parsed.slug,
        name: parsed.name,
        description: parsed.description ?? null,
        icon: parsed.icon ?? "Package",
        isActive: parsed.isActive ?? true,
        sortOrder: parsed.sortOrder ?? 0,
      },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "ADMIN",
      action: "ADMIN_CATEGORY_CREATED",
      entityType: "ItemCategory",
      entityId: category.id,
      correlationId: ctx.correlationId,
    });

    return NextResponse.json({ category }, { status: 201 });
  },
  { requireAdmin: true }
);
