import { NextResponse } from "next/server";
import { registerSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { attachSessionCookie } from "@/server/middleware/session";
import { registerUser } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const parsed = registerSchema.parse(body);

    const result = await registerUser(parsed, {
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      correlationId: ctx.correlationId,
    });

    const res = NextResponse.json(
      {
        user: result.user,
        ...(result.verificationToken
          ? { devVerificationToken: result.verificationToken }
          : {}),
      },
      { status: 201 }
    );
    attachSessionCookie(res, result.rawToken, result.expires);
    return res;
  },
  {
    rateLimit: { bucket: "auth-register", limit: 10, windowMs: 60_000 },
  }
);
