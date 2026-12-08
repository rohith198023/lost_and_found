import { NextResponse } from "next/server";
import { itemSearchSchema } from "@/lib/validation/item";
import { withApiHandler } from "@/server/middleware/api-handler";
import { searchItems } from "@/server/modules/items/item.service";

export const GET = withApiHandler(async (req, ctx) => {
  const url = new URL(req.url);
  const raw = Object.fromEntries(url.searchParams.entries());
  const parsed = itemSearchSchema.parse(raw);

  const result = await searchItems({
    ...parsed,
    viewerId: ctx.user?.id ?? null,
    viewerRole: ctx.user?.role ?? null,
  });

  return NextResponse.json(result);
});
