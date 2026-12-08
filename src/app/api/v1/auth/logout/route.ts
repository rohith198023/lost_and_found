import { NextResponse } from "next/server";
import { withApiHandler } from "@/server/middleware/api-handler";
import { clearSessionCookie } from "@/server/middleware/session";
import { logoutSession } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(async (_req, ctx) => {
  if (ctx.user) {
    await logoutSession(ctx.user.sessionId, ctx.user.id, {
      ipAddress: ctx.ipAddress,
      correlationId: ctx.correlationId,
    });
  }
  const res = NextResponse.json({ success: true });
  clearSessionCookie(res);
  return res;
});
