import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createNotification } from "@/server/modules/notifications/notification.service";
import { runMatchingForItem } from "@/server/modules/matching/matching.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    item: { findUnique: vi.fn(), findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/server/integrations/gemini-provider", () => ({
  geminiProvider: {
    isConfigured: vi.fn(),
    generateMatchExplanation: vi.fn(),
  },
}));

vi.mock("@/server/modules/audit/audit.service", () => ({
  recordAuditLog: vi.fn(),
}));

vi.mock("@/server/modules/notifications/notification.service", () => ({
  createNotification: vi.fn(),
}));

const now = new Date();

function makeItem(overrides: Record<string, unknown> = {}) {
  return {
    id: "lost-1",
    ownerId: "owner-lost",
    itemType: "LOST" as const,
    categoryId: "cat-1",
    status: "OPEN",
    title: "Black Sony WH-1000XM5 Headphones",
    description: "Black wireless noise-cancelling headphones in carrying case.",
    brand: "Sony",
    model: "WH-1000XM5",
    color: "Black",
    distinguishingFeatures: "Scratch on left ear cup",
    eventAt: now,
    latitude: 47.655,
    longitude: -122.308,
    embeddingJson: null,
    images: [],
    attributes: [],
    ...overrides,
  };
}

describe("matching.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(geminiProvider.isConfigured).mockReturnValue(false);
    vi.mocked(geminiProvider.generateMatchExplanation).mockResolvedValue(null);
  });

  it("returns 0 matches when source item is missing or in terminal status", async () => {
    vi.mocked(prisma.item.findUnique).mockResolvedValue(null);
    expect(await runMatchingForItem("missing")).toEqual({
      matchesCreatedOrUpdated: 0,
    });

    vi.mocked(prisma.item.findUnique).mockResolvedValue(
      makeItem({ status: "RECOVERED" }) as never
    );
    expect(await runMatchingForItem("lost-1")).toEqual({
      matchesCreatedOrUpdated: 0,
    });
    expect(prisma.item.findMany).not.toHaveBeenCalled();
  });

  it("skips BELOW_THRESHOLD candidates and persists qualifying matches with notifications", async () => {
    vi.mocked(prisma.item.findUnique).mockResolvedValue(makeItem() as never);
    vi.mocked(prisma.item.findMany).mockResolvedValue([
      makeItem({
        id: "found-good",
        ownerId: "owner-found",
        itemType: "FOUND",
        title: "Found Sony WH-1000XM5 Black Headphones",
        description: "Found black Sony noise-cancelling headphones in case.",
        latitude: 47.6551,
        longitude: -122.3081,
      }),
      makeItem({
        id: "found-unrelated",
        ownerId: "owner-other",
        itemType: "FOUND",
        title: "Silver Mechanical Keyboard",
        description: "Unrelated aluminum keyboard",
        brand: "Keychron",
        model: "Q1",
        color: "Silver",
        latitude: 34.05,
        longitude: -118.24,
        eventAt: new Date(now.getTime() - 90 * 24 * 3600_000),
      }),
    ] as never);

    const txMock = {
      match: { upsert: vi.fn().mockResolvedValue({ id: "match-1" }) },
      matchEvidence: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
      cb(txMock as never)
    );

    const result = await runMatchingForItem("lost-1", "corr-1");
    expect(result).toEqual({ matchesCreatedOrUpdated: 1 });
    expect(txMock.match.upsert).toHaveBeenCalledTimes(1);
    expect(txMock.matchEvidence.createMany).toHaveBeenCalledTimes(1);
    expect(createNotification).toHaveBeenCalledTimes(2);
    expect(recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "MATCHING_ENGINE_EXECUTED",
        entityId: "lost-1",
      })
    );
  });

  it("uses bounded concurrent batches for Gemini match explanations when configured", async () => {
    vi.mocked(geminiProvider.isConfigured).mockReturnValue(true);
    vi.mocked(geminiProvider.generateMatchExplanation).mockResolvedValue(
      "AI explanation: strong Sony WH-1000XM5 alignment."
    );
    vi.mocked(prisma.item.findUnique).mockResolvedValue(makeItem() as never);
    vi.mocked(prisma.item.findMany).mockResolvedValue(
      [1, 2, 3, 4].map((n) =>
        makeItem({
          id: `found-${n}`,
          ownerId: `owner-${n}`,
          itemType: "FOUND",
        })
      ) as never
    );

    const txMock = {
      match: { upsert: vi.fn().mockResolvedValue({ id: "match-x" }) },
      matchEvidence: { deleteMany: vi.fn(), createMany: vi.fn() },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
      cb(txMock as never)
    );

    const result = await runMatchingForItem("lost-1", "corr-1");
    expect(result.matchesCreatedOrUpdated).toBe(4);
    expect(geminiProvider.generateMatchExplanation).toHaveBeenCalledTimes(4);
    expect(txMock.match.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          explanation: "AI explanation: strong Sony WH-1000XM5 alignment.",
        }),
      })
    );
  });
});
