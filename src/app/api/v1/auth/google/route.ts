import { NextResponse } from "next/server";
import { generateOpaqueToken } from "@/lib/security/tokens";
import { withApiHandler } from "@/server/middleware/api-handler";
import {
  buildGoogleOAuthUrl,
  isGoogleOAuthConfigured,
} from "@/server/modules/auth/auth.service";

export const GET = withApiHandler(async () => {
  if (!isGoogleOAuthConfigured()) {
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
    return NextResponse.redirect(
      `${appUrl}/login?error=google_oauth_not_configured`
    );
  }

  const state = generateOpaqueToken(16);
  const authUrl = buildGoogleOAuthUrl(state);
  const res = NextResponse.redirect(authUrl);
  res.cookies.set("lf_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600, // 10 minutes
  });
  return res;
});
