import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { RateLimitError } from "@/lib/utilities/errors";
import { getClientIp } from "@/server/middleware/api-handler";
import { checkRateLimit } from "@/server/middleware/rate-limit";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    $executeRaw: vi.fn(),
  },
}));

describe("Database-backed rate limiting", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("allows requests within the configured limit", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([
      { count: 2, resetAt: new Date(Date.now() + 60_000) },
    ] as never);

    await expect(
      checkRateLimit({ key: "login:127.0.0.1", limit: 5, windowMs: 60_000 })
    ).resolves.toBeUndefined();
  });

  it("rejects requests beyond the limit", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([
      { count: 6, resetAt: new Date(Date.now() + 60_000) },
    ] as never);

    await expect(
      checkRateLimit({ key: "login:127.0.0.1", limit: 5, windowMs: 60_000 })
    ).rejects.toBeInstanceOf(RateLimitError);
  });

  it("uses the client address after the trusted proxy chain", () => {
    const previousHops = process.env.TRUSTED_PROXY_HOPS;
    process.env.TRUSTED_PROXY_HOPS = "1";
    try {
      const request = new NextRequest("https://example.test/api", {
        headers: {
          "x-forwarded-for": "203.0.113.99, 198.51.100.10",
        },
      });

      expect(getClientIp(request)).toBe("198.51.100.10");
    } finally {
      if (previousHops === undefined) {
        delete process.env.TRUSTED_PROXY_HOPS;
      } else {
        process.env.TRUSTED_PROXY_HOPS = previousHops;
      }
    }
  });
});
