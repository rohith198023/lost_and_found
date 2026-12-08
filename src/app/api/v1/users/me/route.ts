import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { updateProfileSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { clearSessionCookie } from "@/server/middleware/session";
import { recordAuditLog } from "@/server/modules/audit/audit.service";

export const GET = withApiHandler(
  async (_req, ctx) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: ctx.user!.id },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        status: true,
        emailVerified: true,
        createdAt: true,
        profile: true,
        _count: {
          select: {
            items: true,
            claimantRecoveries: true,
            finderRecoveries: true,
          },
        },
      },
    });
    return NextResponse.json({ user });
  },
  { requireAuth: true }
);

export const PATCH = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const data = updateProfileSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      if (data.name !== undefined) {
        await tx.user.update({
          where: { id: ctx.user!.id },
          data: { name: data.name },
        });
      }

      const profile = await tx.userProfile.upsert({
        where: { userId: ctx.user!.id },
        update: {
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.preferredContact !== undefined
            ? { preferredContact: data.preferredContact }
            : {}),
          ...(data.bio !== undefined ? { bio: data.bio } : {}),
          ...(data.city !== undefined ? { city: data.city } : {}),
          ...(data.notifyInApp !== undefined
            ? { notifyInApp: data.notifyInApp }
            : {}),
          ...(data.notifyEmail !== undefined
            ? { notifyEmail: data.notifyEmail }
            : {}),
          ...(data.notifyPush !== undefined
            ? { notifyPush: data.notifyPush }
            : {}),
          ...(data.showApproximateLocation !== undefined
            ? { showApproximateLocation: data.showApproximateLocation }
            : {}),
        },
        create: {
          userId: ctx.user!.id,
          phone: data.phone ?? null,
          preferredContact: data.preferredContact ?? "IN_APP",
          bio: data.bio ?? null,
          city: data.city ?? null,
          notifyInApp: data.notifyInApp ?? true,
          notifyEmail: data.notifyEmail ?? true,
          notifyPush: data.notifyPush ?? false,
          showApproximateLocation: data.showApproximateLocation ?? true,
        },
      });

      return profile;
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "USER",
      action: "PROFILE_UPDATED",
      entityType: "UserProfile",
      entityId: updated.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });

    return NextResponse.json({ profile: updated });
  },
  { requireAuth: true }
);

export const DELETE = withApiHandler(
  async (_req, ctx) => {
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: ctx.user!.id },
        data: {
          status: "DELETED",
          deletedAt: new Date(),
          email: `deleted_${ctx.user!.id}@deleted.local`,
          name: "Deleted User",
          passwordHash: null,
        },
      });
      await tx.session.deleteMany({ where: { userId: ctx.user!.id } });
    });

    await recordAuditLog({
      actorId: ctx.user!.id,
      actorType: "USER",
      action: "ACCOUNT_DELETED",
      entityType: "User",
      entityId: ctx.user!.id,
      correlationId: ctx.correlationId,
      ipAddress: ctx.ipAddress,
    });

    const res = NextResponse.json({ deleted: true });
    clearSessionCookie(res);
    return res;
  },
  { requireAuth: true }
);
