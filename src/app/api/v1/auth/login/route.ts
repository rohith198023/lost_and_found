import { NextResponse } from "next/server";
import { loginSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { attachSessionCookie } from "@/server/middleware/session";
import { loginUser } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const parsed = loginSchema.parse(body);

    const result = await loginUser(parsed, {
      ipAddress: ctx.ipAddress,
      userAgent: ctx.userAgent,
      correlationId: ctx.correlationId,
    });

    const res = NextResponse.json({ user: result.user }, { status: 200 });
    attachSessionCookie(res, result.rawToken, result.expires);
    return res;
  },
  {
    rateLimit: { bucket: "auth-login", limit: 15, windowMs: 60_000 },
  }
);
