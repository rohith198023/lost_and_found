import { NextRequest, NextResponse } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { getSessionUser } from "@/server/middleware/session";
import { checkRateLimit } from "@/server/middleware/rate-limit";
import { RateLimitError } from "@/lib/utilities/errors";
import { getClientIp, withApiHandler } from "@/server/middleware/api-handler";

vi.mock("@/server/middleware/session", () => ({
  getSessionUser: vi.fn(),
  SESSION_TTL_MS: 86400000,
}));

vi.mock("@/server/middleware/rate-limit", () => ({
  checkRateLimit: vi.fn(),
}));

describe("api-handler middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    vi.mocked(getSessionUser).mockResolvedValue(null);
    vi.mocked(checkRateLimit).mockResolvedValue(undefined);
  });

  it("extracts client IP respecting TRUSTED_PROXY_HOPS", () => {
    const req = new NextRequest("http://localhost/api/test", {
      headers: { "x-forwarded-for": "203.0.113.1, 10.0.0.1" },
    });
    expect(getClientIp(req)).toBe("10.0.0.1");

    vi.stubEnv("TRUSTED_PROXY_HOPS", "2");
    expect(getClientIp(req)).toBe("203.0.113.1");

    vi.stubEnv("TRUSTED_PROXY_HOPS", "0");
    expect(getClientIp(req)).toBe("unknown");
  });

  it("returns 401 when requireAuth is true and no session exists", async () => {
    const handler = withApiHandler(
      async () => NextResponse.json({ ok: true }),
      { requireAuth: true }
    );
    const req = new NextRequest("http://localhost/api/protected");
    const res = await handler(req);
    expect(res.status).toBe(401);
  });

  it("returns 403 when requireAdmin is true for a regular USER", async () => {
    vi.mocked(getSessionUser).mockResolvedValue({
      id: "u-1",
      email: "user@example.com",
      name: "User",
      role: "USER",
      status: "ACTIVE",
      sessionId: "s-1",
      emailVerified: null,
    });

    const handler = withApiHandler(
      async () => NextResponse.json({ ok: true }),
      { requireAdmin: true }
    );
    const req = new NextRequest("http://localhost/api/admin");
    const res = await handler(req);
    expect(res.status).toBe(403);
  });

  it("returns 429 when rate limiter rejects the request", async () => {
    vi.mocked(checkRateLimit).mockRejectedValue(
      new RateLimitError("Too many requests")
    );
    const handler = withApiHandler(
      async () => NextResponse.json({ ok: true }),
      { rateLimit: { bucket: "login", limit: 5, windowMs: 60_000 } }
    );
    const req = new NextRequest("http://localhost/api/login");
    const res = await handler(req);
    expect(res.status).toBe(429);
  });

  it("returns 422 on Zod validation error and sets x-correlation-id on success", async () => {
    const schema = z.object({ title: z.string().min(3) });
    const handler = withApiHandler(async (req) => {
      const body = schema.parse(await req.json());
      return NextResponse.json({ title: body.title });
    });

    const badReq = new NextRequest("http://localhost/api/items", {
      method: "POST",
      body: JSON.stringify({ title: "a" }),
    });
    const badRes = await handler(badReq);
    expect(badRes.status).toBe(422);

    const goodReq = new NextRequest("http://localhost/api/items", {
      method: "POST",
      headers: { "x-correlation-id": "corr-123" },
      body: JSON.stringify({ title: "MacBook Pro" }),
    });
    const goodRes = await handler(goodReq);
    expect(goodRes.status).toBe(200);
    expect(goodRes.headers.get("x-correlation-id")).toBe("corr-123");
  });
});
