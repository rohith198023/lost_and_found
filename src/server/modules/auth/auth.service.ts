import { prisma } from "@/lib/database/prisma";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import { generateOpaqueToken, hashToken } from "@/lib/security/tokens";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "@/lib/utilities/errors";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { emailProvider } from "@/server/integrations/email-provider";
import {
  createSessionForUser,
  type SessionCreationResult,
} from "./session-factory";

export {
  buildGoogleOAuthUrl,
  handleGoogleOAuthCallback,
  isGoogleOAuthConfigured,
} from "./google-oauth.service";
export type { SessionCreationResult };

const TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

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
