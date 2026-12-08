import { prisma } from "@/lib/database/prisma";
import {
  ServiceUnavailableError,
  UnauthorizedError,
} from "@/lib/utilities/errors";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import {
  createSessionForUser,
  type SessionCreationResult,
} from "./session-factory";

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim()
  );
}

export function buildGoogleOAuthUrl(state: string): string {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  if (!clientId) {
    throw new ServiceUnavailableError(
      "Google OAuth is not configured on this server."
    );
  }
  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const redirectUri = `${appUrl}/api/v1/auth/google/callback`;

  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("access_type", "offline");
  url.searchParams.set("prompt", "select_account");
  return url.toString();
}

export async function handleGoogleOAuthCallback(
  code: string,
  meta: { ipAddress: string; userAgent: string; correlationId: string }
): Promise<SessionCreationResult> {
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) {
    throw new ServiceUnavailableError("Google OAuth is not configured.");
  }

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const redirectUri = `${appUrl}/api/v1/auth/google/callback`;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenRes.ok) {
    throw new UnauthorizedError("Failed to exchange Google authorization code.");
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token?: string;
    expires_in?: number;
    id_token?: string;
    scope?: string;
    token_type?: string;
  };

  const userInfoRes = await fetch(
    "https://www.googleapis.com/oauth2/v3/userinfo",
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    }
  );

  if (!userInfoRes.ok) {
    throw new UnauthorizedError("Failed to fetch Google user profile.");
  }

  const googleUser = (await userInfoRes.json()) as {
    sub: string;
    email: string;
    email_verified?: boolean;
    name?: string;
    picture?: string;
  };

  if (!googleUser.email || !googleUser.sub) {
    throw new UnauthorizedError("Google account did not return an email.");
  }

  const email = googleUser.email.toLowerCase();

  const user = await prisma.$transaction(async (tx) => {
    let existing = await tx.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        emailVerified: true,
        deletedAt: true,
      },
    });

    if (existing && (existing.deletedAt || existing.status === "SUSPENDED")) {
      throw new UnauthorizedError("This account is suspended.");
    }

    if (!existing) {
      existing = await tx.user.create({
        data: {
          email,
          name: googleUser.name || email.split("@")[0],
          emailVerified: googleUser.email_verified ? new Date() : null,
          role: "USER",
          status: "ACTIVE",
          profile: {
            create: {
              avatarUrl: googleUser.picture ?? null,
              preferredContact: "IN_APP",
            },
          },
        },
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          emailVerified: true,
          deletedAt: true,
        },
      });
    }

    await tx.account.upsert({
      where: {
        provider_providerAccountId: {
          provider: "google",
          providerAccountId: googleUser.sub,
        },
      },
      update: {
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? undefined,
        expiresAt: tokenData.expires_in
          ? Math.floor(Date.now() / 1000) + tokenData.expires_in
          : undefined,
      },
      create: {
        userId: existing.id,
        type: "oauth",
        provider: "google",
        providerAccountId: googleUser.sub,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token ?? null,
        expiresAt: tokenData.expires_in
          ? Math.floor(Date.now() / 1000) + tokenData.expires_in
          : null,
        tokenType: tokenData.token_type ?? null,
        scope: tokenData.scope ?? null,
        idToken: tokenData.id_token ?? null,
      },
    });

    return existing;
  });

  const session = await createSessionForUser(
    user.id,
    meta.ipAddress,
    meta.userAgent
  );

  await recordAuditLog({
    actorId: user.id,
    actorType: user.role === "ADMIN" ? "ADMIN" : "USER",
    action: "USER_LOGGED_IN_GOOGLE",
    entityType: "User",
    entityId: user.id,
    correlationId: meta.correlationId,
    ipAddress: meta.ipAddress,
  });

  return {
    ...session,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      emailVerified: user.emailVerified,
    },
  };
}
