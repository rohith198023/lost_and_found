import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { NotFoundError } from "@/lib/utilities/errors";
import { updateUserAdminSchema } from "@/lib/validation/admin";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

export const PATCH = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const existing = await prisma.user.findUnique({
      where: { id: params.id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError("User not found.");
    }

    const body = await req.json();
    const parsed = updateUserAdminSchema.parse(body);

    const updated = await prisma.user.update({
      where: { id: params.id },
      data: {
        ...(parsed.role !== undefined ? { role: parsed.role } : {}),
        ...(parsed.status !== undefined ? { status: parsed.status } : {}),
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
      },
    });

    if (parsed.status === "SUSPENDED") {
      await prisma.session.deleteMany({ where: { userId: params.id } });
    }

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "ADMIN",
      action: "ADMIN_USER_UPDATED",
      entityType: "User",
      entityId: params.id,
      correlationId: ctx.correlationId,
      metadata: parsed,
    });

    return NextResponse.json({ user: updated });
  },
  { requireAdmin: true }
);
