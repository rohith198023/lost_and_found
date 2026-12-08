import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(async (_req, ctx) => {
  if (!ctx.user) {
    return NextResponse.json({ user: null });
  }

  const profile = await prisma.userProfile.findUnique({
    where: { userId: ctx.user.id },
  });

  return NextResponse.json({
    user: {
      ...ctx.user,
      profile,
    },
  });
});
