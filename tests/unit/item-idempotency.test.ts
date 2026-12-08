import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { ConflictError } from "@/lib/utilities/errors";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createItemReport } from "@/server/modules/items/item.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    item: { findUnique: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/server/modules/audit/audit.service", () => ({
  recordAuditLog: vi.fn(),
}));

const input = {
  title: "Lost blue backpack",
  categoryId: "category-1",
  description: "Blue backpack lost near the central library.",
  eventAt: "2026-01-10T12:00:00.000Z",
  locationDescription: "Central library",
  contactPreference: "IN_APP" as const,
};

const fingerprint = createHash("sha256")
  .update(JSON.stringify({ itemType: "LOST", input }))
  .digest("hex");

const existingReport = {
  id: "item-1",
  ownerId: "owner-1",
  submissionFingerprint: fingerprint,
  title: input.title,
  description: input.description,
  privateDetails: null,
  itemType: "LOST" as const,
  categoryId: input.categoryId,
  brand: null,
  model: null,
  color: null,
  distinguishingFeatures: null,
  status: "OPEN",
  eventAt: new Date(input.eventAt),
  latitude: null,
  longitude: null,
  locationDescription: input.locationDescription,
  location: null,
  storageInfo: null,
  rewardAmount: null,
  rewardCurrency: "USD",
  contactPreference: input.contactPreference,
  aiSummary: null,
  isSeedData: false,
  createdAt: new Date(input.eventAt),
  updatedAt: new Date(input.eventAt),
  owner: { name: "Report owner" },
  category: { name: "Bags", slug: "bags" },
  images: [],
  attributes: [],
};

describe("Item report idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.item.findUnique).mockResolvedValue(
      existingReport as never
    );
  });

  it("returns the original report without repeating creation side effects", async () => {
    const result = await createItemReport("owner-1", "LOST", input, {
      correlationId: "correlation-1",
      ipAddress: "127.0.0.1",
      idempotencyKey: "7a2c20d5-fd9c-46c1-8bf2-4c83680a0db1",
    });

    expect(result).toMatchObject({
      item: { id: "item-1" },
      created: false,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(recordAuditLog).not.toHaveBeenCalled();
  });

  it("rejects reuse of a key for a different report payload", async () => {
    vi.mocked(prisma.item.findUnique).mockResolvedValue({
      ...existingReport,
      submissionFingerprint: "different-payload",
    } as never);

    await expect(
      createItemReport("owner-1", "LOST", input, {
        correlationId: "correlation-1",
        ipAddress: "127.0.0.1",
        idempotencyKey: "7a2c20d5-fd9c-46c1-8bf2-4c83680a0db1",
      })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
