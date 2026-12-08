import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { createReportSchema } from "@/lib/validation/admin";
import { withApiHandler } from "@/server/middleware/api-handler";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const parsed = createReportSchema.parse(body);

    const report = await prisma.report.create({
      data: {
        reporterId: ctx.user!.id,
        targetItemId: parsed.targetItemId ?? null,
        targetUserId: parsed.targetUserId ?? null,
        targetRecoveryId: parsed.targetRecoveryId ?? null,
        reason: parsed.reason,
        description: parsed.description,
        status: "OPEN",
      },
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "USER",
      action: "REPORT_SUBMITTED",
      entityType: "Report",
      entityId: report.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });

    return NextResponse.json({ report }, { status: 201 });
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "reports-create", limit: 10, windowMs: 60_000 },
  }
);
