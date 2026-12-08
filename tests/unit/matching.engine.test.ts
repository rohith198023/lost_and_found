import { describe, expect, it } from "vitest";
import {
  classifyMatchTier,
  computeAttributeSimilarity,
  computeLocationSimilarity,
  computeTimeSimilarity,
  cosineSimilarity,
  evaluateCandidateMatch,
  type MatchCandidateItem,
} from "@/server/modules/matching/matching.engine";

function makeItem(overrides: Partial<MatchCandidateItem>): MatchCandidateItem {
  return {
    id: "item-1",
    itemType: "LOST",
    categoryId: "cat-electronics",
    title: "Apple MacBook Pro 14 Space Black",
    description: "Lost 14 inch MacBook Pro in a dark gray sleeve near Westlake station",
    brand: "Apple",
    model: "MacBook Pro 14",
    color: "Black",
    distinguishingFeatures: "Small scratch near left USB-C port",
    eventAt: new Date("2026-12-07T10:00:00.000Z"),
    latitude: 47.6114,
    longitude: -122.3375,
    embedding: null,
    imageVisualSummaries: [],
    imageEmbeddings: [],
    extraAttributes: [],
    ...overrides,
  };
}

describe("AI Matching Engine", () => {
  it("excludes incompatible categories with BELOW_THRESHOLD", () => {
    const lost = makeItem({ categoryId: "cat-electronics" });
    const found = makeItem({ id: "item-2", itemType: "FOUND", categoryId: "cat-wallets" });
    const result = evaluateCandidateMatch(lost, found);
    expect(result.confidenceScore).toBe(0);
    expect(result.categoryTier).toBe("BELOW_THRESHOLD");
  });

  it("scores closely matching lost and found items highly", () => {
    const lost = makeItem({});
    const found = makeItem({
      id: "item-2",
      itemType: "FOUND",
      title: "Space Black MacBook Pro 14 in gray sleeve",
      description: "Found 14 inch Apple MacBook Pro in dark gray sleeve at Westlake station",
      eventAt: new Date("2026-12-07T12:00:00.000Z"),
      latitude: 47.6118,
      longitude: -122.3369,
    });
    const result = evaluateCandidateMatch(lost, found);
    expect(result.confidenceScore).toBeGreaterThanOrEqual(65);
    expect(["STRONG", "PROMISING"]).toContain(result.categoryTier);
    expect(result.signals.distanceKm).not.toBeNull();
    expect(result.signals.distanceKm!).toBeLessThan(1);
  });

  it("does not label a text-only match as strong", () => {
    const lost = makeItem({
      description:
        "Lost a MacBook Pro 14 in a gray sleeve near Westlake station.",
      distinguishingFeatures: "Small scratch near the left USB-C port.",
    });
    const found = makeItem({
      id: "item-2",
      itemType: "FOUND",
      description:
        "Found a MacBook Pro 14 in a gray sleeve near Westlake station.",
      distinguishingFeatures: "No scratch near the left USB-C port.",
      eventAt: lost.eventAt,
      latitude: lost.latitude,
      longitude: lost.longitude,
    });

    const result = evaluateCandidateMatch(lost, found);
    expect(result.confidenceScore).toBeLessThan(85);
    expect(result.categoryTier).toBe("PROMISING");
  });

  it("uses vector cosine similarity when embeddings are provided", () => {
    const identical = cosineSimilarity([1, 0, 1], [1, 0, 1]);
    const orthogonal = cosineSimilarity([1, 0], [0, 1]);
    const opposite = cosineSimilarity([1, 0], [-1, 0]);
    expect(identical).toBeCloseTo(1, 5);
    expect(orthogonal).toBe(0);
    expect(opposite).toBe(0);
  });

  it("handles missing coordinates gracefully without crashing", () => {
    const lost = makeItem({ latitude: null, longitude: null });
    const found = makeItem({ id: "item-2", itemType: "FOUND", latitude: null, longitude: null });
    const loc = computeLocationSimilarity(lost, found);
    expect(loc.distanceKm).toBeNull();
    expect(loc.score).toBe(0.3);
  });

  it("penalizes items found significantly before they were lost", () => {
    const lostAt = new Date("2026-12-07T12:00:00.000Z");
    const foundAt = new Date("2026-12-05T12:00:00.000Z"); // 48h before lost
    const time = computeTimeSimilarity(lostAt, foundAt);
    expect(time.score).toBeLessThan(0.1);
  });

  it("classifies match tiers accurately", () => {
    expect(classifyMatchTier(90)).toBe("STRONG");
    expect(classifyMatchTier(70)).toBe("PROMISING");
    expect(classifyMatchTier(50)).toBe("WEAK");
    expect(classifyMatchTier(39.9)).toBe("BELOW_THRESHOLD");
  });

  it("computes attribute similarity accurately", () => {
    const a = makeItem({ brand: "Bellroy", model: "Hide & Seek", color: "Brown" });
    const b = makeItem({ brand: "Bellroy", model: "Hide & Seek", color: "Brown" });
    expect(computeAttributeSimilarity(a, b)).toBe(1);
  });
});
