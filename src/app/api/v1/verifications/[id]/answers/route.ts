import { NextResponse } from "next/server";
import { submitVerificationAnswersSchema } from "@/lib/validation/verification";
import { withApiHandler } from "@/server/middleware/api-handler";
import { submitVerificationAnswers } from "@/server/modules/verification/verification.service";

export const POST = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const body = await req.json();
    const { answers } = submitVerificationAnswersSchema.parse(body);

    const verification = await submitVerificationAnswers(
      params.id,
      ctx.user!.id,
      answers,
      ctx.correlationId
    );

    return NextResponse.json({ verification });
  },
  { requireAuth: true }
);
