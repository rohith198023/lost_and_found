import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { timingSafeEqualStrings } from "@/lib/security/tokens";
import { withApiHandler } from "@/server/middleware/api-handler";
import { attachSessionCookie } from "@/server/middleware/session";
import { handleGoogleOAuthCallback } from "@/server/modules/auth/auth.service";

export const GET = withApiHandler(async (req, ctx) => {
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const errorParam = url.searchParams.get("error");

  if (errorParam || !code || !state) {
    return NextResponse.redirect(`${appUrl}/login?error=google_oauth_denied`);
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("lf_oauth_state")?.value;
  if (!savedState || !timingSafeEqualStrings(savedState, state)) {
    return NextResponse.redirect(`${appUrl}/login?error=invalid_oauth_state`);
  }

  const result = await handleGoogleOAuthCallback(code, {
    ipAddress: ctx.ipAddress,
    userAgent: ctx.userAgent,
    correlationId: ctx.correlationId,
  });

  const res = NextResponse.redirect(`${appUrl}/dashboard`);
  res.cookies.delete("lf_oauth_state");
  attachSessionCookie(res, result.rawToken, result.expires);
  return res;
});
