import { prisma } from "@/lib/database/prisma";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import { generateOpaqueToken, hashToken } from "@/lib/security/tokens";
import {
  BadRequestError,
  ConflictError,
  ServiceUnavailableError,
  UnauthorizedError,
} from "@/lib/utilities/errors";
import { SESSION_TTL_MS } from "@/server/middleware/session";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { emailProvider } from "@/server/integrations/email-provider";

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface SessionCreationResult {
  rawToken: string;
  expires: Date;
  user: {
    id: string;
    email: string;
    name: string;
    role: string;
    emailVerified: Date | null;
  };
}

async function createSessionForUser(
  userId: string,
  ipAddress: string,
  userAgent: string
): Promise<{ rawToken: string; expires: Date }> {
  const rawToken = generateOpaqueToken(32);
  const tokenHash = hashToken(rawToken);
  const expires = new Date(Date.now() + SESSION_TTL_MS);

  await prisma.session.create({
    data: {
      sessionToken: tokenHash,
      userId,
      expires,
      ipAddress,
      userAgent: userAgent.slice(0, 250),
    },
  });

  return { rawToken, expires };
}

export async function registerUser(
  input: { name: string; email: string; password: string },
  meta: { ipAddress: string; userAgent: string; correlationId: string }
): Promise<SessionCreationResult & { verificationToken?: string }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing) {
    throw new ConflictError("An account with this email already exists.");
  }

  const passwordHash = await hashPassword(input.password);
  const rawVerifyToken = generateOpaqueToken(24);
  const verifyTokenHash = hashToken(rawVerifyToken);

  const user = await prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        passwordHash,
        role: "USER",
        status: "ACTIVE",
        profile: {
          create: {
            preferredContact: "IN_APP",
            notifyInApp: true,
            notifyEmail: true,
          },
        },
      },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        emailVerified: true,
      },
    });

    await tx.verificationToken.create({
      data: {
        identifier: created.email,
        token: verifyTokenHash,
        type: "EMAIL_VERIFICATION",
        expires: new Date(Date.now() + TOKEN_TTL_MS),
      },
    });

    return created;
  });

  const session = await createSessionForUser(
    user.id,
    meta.ipAddress,
    meta.userAgent
  );

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const verifyUrl = `${appUrl}/verify-email?token=${rawVerifyToken}`;

  await emailProvider.send({
    to: user.email,
    subject: "Verify your Lost & Found Detective email",
    text: `Welcome ${user.name}! Verify your email here: ${verifyUrl}`,
    html: `<p>Welcome ${user.name}!</p><p><a href="${verifyUrl}">Verify your email address</a></p>`,
  });

  await recordAuditLog({
    actorId: user.id,
    actorType: "USER",
    action: "USER_REGISTERED",
    entityType: "User",
    entityId: user.id,
    correlationId: meta.correlationId,
    ipAddress: meta.ipAddress,
  });

  return {
    ...session,
    user,
    // Return token only in non-production when email provider is unconfigured for local testing
    ...(process.env.NODE_ENV !== "production" && !emailProvider.isConfigured()
      ? { verificationToken: rawVerifyToken }
      : {}),
  };
}

export async function loginUser(
  input: { email: string; password: string },
  meta: { ipAddress: string; userAgent: string; correlationId: string }
): Promise<SessionCreationResult> {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      status: true,
      passwordHash: true,
      emailVerified: true,
      deletedAt: true,
    },
  });

  if (!user || !user.passwordHash || user.deletedAt) {
    throw new UnauthorizedError("Invalid email or password.");
  }

  if (user.status === "SUSPENDED" || user.status === "DELETED") {
    throw new UnauthorizedError("This account is currently suspended.");
  }

  const valid = await verifyPassword(user.passwordHash, input.password);
  if (!valid) {
    throw new UnauthorizedError("Invalid email or password.");
  }

  const session = await createSessionForUser(
    user.id,
    meta.ipAddress,
    meta.userAgent
  );

  await recordAuditLog({
    actorId: user.id,
    actorType: user.role === "ADMIN" ? "ADMIN" : "USER",
    action: "USER_LOGGED_IN",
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

export async function logoutSession(
  sessionId: string,
  userId: string,
  meta: { ipAddress: string; correlationId: string }
): Promise<void> {
  await prisma.session.deleteMany({ where: { id: sessionId } });
  await recordAuditLog({
    actorId: userId,
    actorType: "USER",
    action: "USER_LOGGED_OUT",
    entityType: "Session",
    entityId: sessionId,
    correlationId: meta.correlationId,
    ipAddress: meta.ipAddress,
  });
}

export async function verifyEmailToken(
  rawToken: string,
  correlationId: string
): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.verificationToken.findUnique({
    where: { token: tokenHash },
  });

  if (
    !record ||
    record.type !== "EMAIL_VERIFICATION" ||
    record.expires < new Date()
  ) {
    throw new BadRequestError("Verification token is invalid or expired.");
  }

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { email: record.identifier },
      data: { emailVerified: new Date() },
      select: { id: true },
    });

    await tx.verificationToken.delete({ where: { id: record.id } });

    await recordAuditLog({
      actorId: user.id,
      actorType: "USER",
      action: "EMAIL_VERIFIED",
      entityType: "User",
      entityId: user.id,
      correlationId,
    });
  });
}

export async function requestPasswordReset(
  email: string,
  correlationId: string
): Promise<{ devResetToken?: string }> {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, name: true, status: true },
  });

  if (!user || user.status === "DELETED" || user.status === "SUSPENDED") {
    // Prevent email enumeration
    return {};
  }

  const rawToken = generateOpaqueToken(24);
  const tokenHash = hashToken(rawToken);

  await prisma.verificationToken.create({
    data: {
      identifier: user.email,
      token: tokenHash,
      type: "PASSWORD_RESET",
      expires: new Date(Date.now() + 60 * 60 * 1000), // 1 hour
    },
  });

  const appUrl =
    process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
  const resetUrl = `${appUrl}/reset-password?token=${rawToken}`;

  await emailProvider.send({
    to: user.email,
    subject: "Reset your Lost & Found Detective password",
    text: `Reset your password using this link (valid for 1 hour): ${resetUrl}`,
    html: `<p>Hi ${user.name},</p><p><a href="${resetUrl}">Reset your password</a> (valid for 1 hour).</p>`,
  });

  await recordAuditLog({
    actorId: user.id,
    actorType: "USER",
    action: "PASSWORD_RESET_REQUESTED",
    entityType: "User",
    entityId: user.id,
    correlationId,
  });

  return process.env.NODE_ENV !== "production" && !emailProvider.isConfigured()
    ? { devResetToken: rawToken }
    : {};
}

export async function resetPasswordWithToken(
  rawToken: string,
  newPassword: string,
  correlationId: string
): Promise<void> {
  const tokenHash = hashToken(rawToken);
  const record = await prisma.verificationToken.findUnique({
    where: { token: tokenHash },
  });

  if (
    !record ||
    record.type !== "PASSWORD_RESET" ||
    record.expires < new Date()
  ) {
    throw new BadRequestError("Password reset token is invalid or expired.");
  }

  const passwordHash = await hashPassword(newPassword);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { email: record.identifier },
      data: { passwordHash },
      select: { id: true },
    });

    // Invalidate all existing sessions on password reset
    await tx.session.deleteMany({ where: { userId: user.id } });
    await tx.verificationToken.delete({ where: { id: record.id } });

    await recordAuditLog({
      actorId: user.id,
      actorType: "USER",
      action: "PASSWORD_RESET_COMPLETED",
      entityType: "User",
      entityId: user.id,
      correlationId,
    });
  });
}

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
