import { NextResponse } from "next/server";
import { verifyEmailSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { verifyEmailToken } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(async (req, ctx) => {
  const body = await req.json();
  const { token } = verifyEmailSchema.parse(body);
  await verifyEmailToken(token, ctx.correlationId);
  return NextResponse.json({ verified: true });
});
