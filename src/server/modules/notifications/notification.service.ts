import type { NotificationType } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { logger } from "@/lib/logging/logger";
import { emailProvider } from "@/server/integrations/email-provider";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      case "'":
        return "&#39;";
      default:
        return character;
    }
  });
}

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl?: string;
  dedupeKey?: string;
}

export async function createNotification(
  input: CreateNotificationInput
): Promise<void> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: input.userId },
      select: {
        email: true,
        name: true,
        profile: {
          select: {
            notifyInApp: true,
            notifyEmail: true,
          },
        },
      },
    });

    if (!user) {
      return;
    }

    const notifyInApp = user.profile?.notifyInApp ?? true;
    const notifyEmail = user.profile?.notifyEmail ?? true;

    if (input.dedupeKey) {
      const existing = await prisma.notification.findUnique({
        where: { dedupeKey: input.dedupeKey },
        select: { id: true },
      });
      if (existing) {
        return;
      }
    }

    let emailSentAt: Date | null = null;
    if (notifyEmail && emailProvider.isConfigured()) {
      const appUrl =
        process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000";
      const fullLink = input.linkUrl ? `${appUrl}${input.linkUrl}` : appUrl;
      const res = await emailProvider.send({
        to: user.email,
        subject: `[Lost & Found Detective] ${input.title}`,
        text: `${input.message}\n\nView details: ${fullLink}`,
        html: `<p>Hi ${escapeHtml(user.name)},</p><p>${escapeHtml(input.message)}</p><p><a href="${escapeHtml(fullLink)}">View details</a></p>`,
      });
      if (res.sent) {
        emailSentAt = new Date();
      }
    }

    if (notifyInApp || notifyEmail) {
      await prisma.notification.create({
        data: {
          userId: input.userId,
          type: input.type,
          title: input.title,
          message: input.message,
          linkUrl: input.linkUrl ?? null,
          dedupeKey: input.dedupeKey ?? null,
          channelInApp: notifyInApp,
          channelEmail: notifyEmail,
          emailSentAt,
        },
      });
    }
  } catch (error) {
    logger.warn("Notification dispatch failed", {
      module: "NotificationService",
      userId: input.userId,
      type: input.type,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
