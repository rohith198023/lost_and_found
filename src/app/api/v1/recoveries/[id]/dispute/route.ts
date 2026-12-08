import { NextResponse } from "next/server";
import { disputeRecoverySchema } from "@/lib/validation/recovery";
import { withApiHandler } from "@/server/middleware/api-handler";
import { disputeRecovery } from "@/server/modules/recovery/recovery.service";

export const POST = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const body = await req.json();
    const parsed = disputeRecoverySchema.parse(body);

    const recovery = await disputeRecovery(
      params.id,
      ctx.user!.id,
      parsed,
      ctx.correlationId
    );
    return NextResponse.json({ recovery });
  },
  { requireAuth: true }
);
