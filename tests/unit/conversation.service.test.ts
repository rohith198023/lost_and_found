import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { ForbiddenError, NotFoundError } from "@/lib/utilities/errors";
import {
  getConversationWithMessages,
  postConversationMessage,
} from "@/server/modules/conversations/conversation.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    conversation: { findUnique: vi.fn() },
    message: { create: vi.fn() },
  },
}));

const sampleConversation = {
  id: "conv-1",
  recovery: {
    id: "rec-1",
    claimantId: "claimant-1",
    finderId: "finder-1",
    status: "OWNERSHIP_CONFIRMED",
    foundItem: { title: "Black Wallet" },
  },
  messages: [],
};

describe("conversation.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("throws NotFoundError when conversation does not exist", async () => {
    vi.mocked(prisma.conversation.findUnique).mockResolvedValue(null);
    await expect(
      getConversationWithMessages("missing", "claimant-1", "USER")
    ).rejects.toBeInstanceOf(NotFoundError);
  });

  it("blocks outsiders from reading private recovery conversations", async () => {
    vi.mocked(prisma.conversation.findUnique).mockResolvedValue(
      sampleConversation as never
    );
    await expect(
      getConversationWithMessages("conv-1", "outsider-1", "USER")
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("allows participants and admins to read conversation messages", async () => {
    vi.mocked(prisma.conversation.findUnique).mockResolvedValue(
      sampleConversation as never
    );
    const asClaimant = await getConversationWithMessages(
      "conv-1",
      "claimant-1",
      "USER"
    );
    const asAdmin = await getConversationWithMessages(
      "conv-1",
      "admin-1",
      "ADMIN"
    );
    expect(asClaimant.id).toBe("conv-1");
    expect(asAdmin.id).toBe("conv-1");
  });

  it("blocks outsiders from posting messages", async () => {
    vi.mocked(prisma.conversation.findUnique).mockResolvedValue(
      sampleConversation as never
    );
    await expect(
      postConversationMessage("conv-1", "outsider-1", "USER", "Hello")
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("creates non-system message for authorized participant", async () => {
    vi.mocked(prisma.conversation.findUnique).mockResolvedValue(
      sampleConversation as never
    );
    vi.mocked(prisma.message.create).mockResolvedValue({
      id: "msg-1",
      body: "Meet at 3pm",
      isSystem: false,
    } as never);

    const msg = await postConversationMessage(
      "conv-1",
      "finder-1",
      "USER",
      "Meet at 3pm"
    );
    expect(msg.id).toBe("msg-1");
    expect(prisma.message.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          conversationId: "conv-1",
          senderId: "finder-1",
          body: "Meet at 3pm",
          isSystem: false,
        },
      })
    );
  });
});
