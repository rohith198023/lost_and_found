import { prisma } from "@/lib/database/prisma";
import { generateOpaqueToken, hashToken } from "@/lib/security/tokens";
import { SESSION_TTL_MS } from "@/server/middleware/session";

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

export async function createSessionForUser(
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
