import { NextResponse } from "next/server";
import { sendMessageSchema } from "@/lib/validation/recovery";
import { withApiHandler } from "@/server/middleware/api-handler";
import {
  getConversationWithMessages,
  postConversationMessage,
} from "@/server/modules/conversations/conversation.service";

export const GET = withApiHandler<{ id: string }>(
  async (_req, ctx, params) => {
    const conversation = await getConversationWithMessages(
      params.id,
      ctx.user!.id,
      ctx.user!.role
    );
    return NextResponse.json({ conversation });
  },
  { requireAuth: true }
);

export const POST = withApiHandler<{ id: string }>(
  async (req, ctx, params) => {
    const body = await req.json();
    const { body: messageBody } = sendMessageSchema.parse(body);

    const message = await postConversationMessage(
      params.id,
      ctx.user!.id,
      ctx.user!.role,
      messageBody
    );
    return NextResponse.json({ message }, { status: 201 });
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "chat-message", limit: 40, windowMs: 60_000 },
  }
);
