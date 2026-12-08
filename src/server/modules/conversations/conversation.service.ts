import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";

export async function getConversationWithMessages(
  conversationId: string,
  userId: string,
  userRole: string
) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      recovery: {
        select: {
          id: true,
          claimantId: true,
          finderId: true,
          status: true,
          foundItem: { select: { title: true } },
        },
      },
      messages: {
        orderBy: { createdAt: "asc" },
        include: {
          sender: { select: { id: true, name: true, role: true } },
        },
      },
    },
  });

  if (!conversation) {
    throw new NotFoundError("Conversation not found.");
  }

  const isAuthorized =
    userRole === "ADMIN" ||
    conversation.recovery.claimantId === userId ||
    conversation.recovery.finderId === userId;

  if (!isAuthorized) {
    throw new ForbiddenError(
      "You do not have permission to access this private conversation."
    );
  }

  return conversation;
}

export async function postConversationMessage(
  conversationId: string,
  senderId: string,
  userRole: string,
  body: string
) {
  const conversation = await prisma.conversation.findUnique({
    where: { id: conversationId },
    include: {
      recovery: {
        select: { claimantId: true, finderId: true, status: true },
      },
    },
  });

  if (!conversation) {
    throw new NotFoundError("Conversation not found.");
  }

  const isAuthorized =
    userRole === "ADMIN" ||
    conversation.recovery.claimantId === senderId ||
    conversation.recovery.finderId === senderId;

  if (!isAuthorized) {
    throw new ForbiddenError(
      "You do not have permission to send messages in this conversation."
    );
  }

  return prisma.message.create({
    data: {
      conversationId,
      senderId,
      body,
      isSystem: false,
    },
    include: {
      sender: { select: { id: true, name: true, role: true } },
    },
  });
}
