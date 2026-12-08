import { NextResponse } from "next/server";
import { verificationReviewSchema } from "@/lib/validation/verification";
import { withApiHandler } from "@/server/middleware/api-handler";
import { reviewVerificationRequest } from "@/server/modules/verification/verification.service";

export const POST = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const body = await req.json();
    const { decision, reviewNotes } = verificationReviewSchema.parse(body);

    const verification = await reviewVerificationRequest(
      params.id,
      ctx.user!.id,
      ctx.user!.role,
      decision,
      reviewNotes,
      ctx.correlationId
    );

    return NextResponse.json({ verification });
  },
  { requireAuth: true }
);
