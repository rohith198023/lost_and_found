import { NextResponse } from "next/server";
import { withApiHandler } from "@/server/middleware/api-handler";
import { confirmHandover } from "@/server/modules/recovery/recovery.service";

export const POST = withApiHandler<{ id: string }>(
  async (_req, ctx, params) => {
    const recovery = await confirmHandover(
      params.id,
      ctx.user!.id,
      ctx.correlationId
    );
    return NextResponse.json({ recovery });
  },
  { requireAuth: true }
);
