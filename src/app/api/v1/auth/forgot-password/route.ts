import { NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { requestPasswordReset } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const { email } = forgotPasswordSchema.parse(body);
    const result = await requestPasswordReset(email, ctx.correlationId);
    return NextResponse.json({
      message:
        "If an account with that email exists, password reset instructions have been sent.",
      ...result,
    });
  },
  {
    rateLimit: { bucket: "auth-forgot", limit: 5, windowMs: 60_000 },
  }
);
