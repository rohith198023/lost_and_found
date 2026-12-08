import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(async () => {
  const categories = await prisma.itemCategory.findMany({
    where: { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ categories });
});
