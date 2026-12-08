import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { NotFoundError } from "@/lib/utilities/errors";
import { resolveReportSchema } from "@/lib/validation/admin";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

export const PATCH = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const existing = await prisma.report.findUnique({
      where: { id: params.id },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError("Report not found.");
    }

    const body = await req.json();
    const parsed = resolveReportSchema.parse(body);

    const report = await prisma.report.update({
      where: { id: params.id },
      data: {
        status: parsed.status,
        resolvedById: ctx.user!.id,
        resolutionNotes: parsed.resolutionNotes ?? null,
      },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "ADMIN",
      action: "ADMIN_REPORT_UPDATED",
      entityType: "Report",
      entityId: params.id,
      correlationId: ctx.correlationId,
      metadata: parsed,
    });

    return NextResponse.json({ report });
  },
  { requireAdmin: true }
);
