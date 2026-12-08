import { describe, expect, it } from "vitest";
import { haversineDistanceKm, isValidCoordinates } from "@/lib/utilities/geo";
import { registerSchema } from "@/lib/validation/auth";
import {
  createLostItemSchema,
  reportIdempotencyKeySchema,
} from "@/lib/validation/item";

describe("Validation & Geo Utilities", () => {
  it("calculates Haversine distance accurately", () => {
    // Seattle downtown to Pike Place (~0.5 - 1.0 km)
    const dist = haversineDistanceKm(47.6114, -122.3375, 47.6097, -122.3422);
    expect(dist).toBeGreaterThan(0.2);
    expect(dist).toBeLessThan(1.0);
  });

  it("validates coordinates bounds", () => {
    expect(isValidCoordinates(47.6, -122.3)).toBe(true);
    expect(isValidCoordinates(95, 0)).toBe(false);
    expect(isValidCoordinates(null, -122.3)).toBe(false);
  });

  it("rejects weak passwords in registration schema", () => {
    const weak = registerSchema.safeParse({
      name: "Test User",
      email: "test@example.com",
      password: "password",
    });
    expect(weak.success).toBe(false);

    const strong = registerSchema.safeParse({
      name: "Test User",
      email: "test@example.com",
      password: "Password1",
    });
    expect(strong.success).toBe(true);
  });

  it("validates lost item payload", () => {
    const valid = createLostItemSchema.safeParse({
      title: "Lost iPhone 15 Pro",
      categoryId: "cat-1",
      description: "Lost near downtown transit center in a black MagSafe case.",
      eventAt: new Date().toISOString(),
      locationDescription: "Downtown Transit Center",
      contactPreference: "IN_APP",
    });
    expect(valid.success).toBe(true);
  });

  it("requires a UUID idempotency key for report creation", () => {
    expect(
      reportIdempotencyKeySchema.safeParse(
        "7a2c20d5-fd9c-46c1-8bf2-4c83680a0db1"
      ).success
    ).toBe(true);
    expect(reportIdempotencyKeySchema.safeParse(null).success).toBe(false);
    expect(reportIdempotencyKeySchema.safeParse("retry-report").success).toBe(
      false
    );
  });
});
