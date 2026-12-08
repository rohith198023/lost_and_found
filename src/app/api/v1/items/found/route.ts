import { NextResponse } from "next/server";
import {
  createFoundItemSchema,
  reportIdempotencyKeySchema,
} from "@/lib/validation/item";
import { withApiHandler } from "@/server/middleware/api-handler";
import { createItemReport } from "@/server/modules/items/item.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const parsed = createFoundItemSchema.parse(body);
    const idempotencyKey = reportIdempotencyKeySchema.parse(
      req.headers.get("Idempotency-Key")
    );

    const result = await createItemReport(ctx.user!.id, "FOUND", parsed, {
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
      idempotencyKey,
    });

    return NextResponse.json({ item: result.item }, {
      status: result.created ? 201 : 200,
    });
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "items-create", limit: 20, windowMs: 60_000 },
  }
);
