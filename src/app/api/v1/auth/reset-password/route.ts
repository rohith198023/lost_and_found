import { NextResponse } from "next/server";
import { resetPasswordSchema } from "@/lib/validation/auth";
import { withApiHandler } from "@/server/middleware/api-handler";
import { resetPasswordWithToken } from "@/server/modules/auth/auth.service";

export const POST = withApiHandler(async (req, ctx) => {
  const body = await req.json();
  const { token, password } = resetPasswordSchema.parse(body);
  await resetPasswordWithToken(token, password, ctx.correlationId);
  return NextResponse.json({ reset: true });
});
