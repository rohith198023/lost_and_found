import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import type { AccountStatus, UserRole } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { hashToken } from "@/lib/security/tokens";

export const SESSION_COOKIE_NAME = "lf_session";
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  status: AccountStatus;
  emailVerified: Date | null;
  sessionId: string;
}

export async function getSessionUser(): Promise<AuthenticatedUser | null> {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!rawToken) {
    return null;
  }

  const tokenHash = hashToken(rawToken);
  const session = await prisma.session.findUnique({
    where: { sessionToken: tokenHash },
    include: {
      user: {
        select: {
          id: true,
          email: true,
          name: true,
          role: true,
          status: true,
          emailVerified: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!session) {
    return null;
  }

  if (session.expires < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => undefined);
    return null;
  }

  if (
    session.user.deletedAt ||
    session.user.status === "DELETED" ||
    session.user.status === "SUSPENDED"
  ) {
    return null;
  }

  return {
    id: session.user.id,
    email: session.user.email,
    name: session.user.name,
    role: session.user.role,
    status: session.user.status,
    emailVerified: session.user.emailVerified,
    sessionId: session.id,
  };
}

export function attachSessionCookie(
  response: NextResponse,
  rawToken: string,
  expires: Date
): void {
  response.cookies.set(SESSION_COOKIE_NAME, rawToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
}

export function clearSessionCookie(response: NextResponse): void {
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}
