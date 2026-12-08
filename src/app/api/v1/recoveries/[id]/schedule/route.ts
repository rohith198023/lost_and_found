import { NextResponse } from "next/server";
import { scheduleHandoverSchema } from "@/lib/validation/recovery";
import { withApiHandler } from "@/server/middleware/api-handler";
import { scheduleHandover } from "@/server/modules/recovery/recovery.service";

export const POST = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const body = await req.json();
    const parsed = scheduleHandoverSchema.parse(body);

    const recovery = await scheduleHandover(
      params.id,
      ctx.user!.id,
      parsed,
      ctx.correlationId
    );

    return NextResponse.json({ recovery });
  },
  { requireAuth: true }
);
