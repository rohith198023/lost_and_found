import type { MatchTier } from "@prisma/client";
import { haversineDistanceKm, isValidCoordinates } from "@/lib/utilities/geo";

export const MATCHING_ALGORITHM_VERSION = "v1.2.0";

export interface MatchWeights {
  image: number;
  description: number;
  attribute: number;
  location: number;
  time: number;
}

export const DEFAULT_MATCH_WEIGHTS: MatchWeights = {
  image: 0.3,
  description: 0.25,
  attribute: 0.2,
  location: 0.15,
  time: 0.1,
};

export interface MatchCandidateItem {
  id: string;
  itemType: "LOST" | "FOUND";
  categoryId: string;
  title: string;
  description: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  distinguishingFeatures: string | null;
  eventAt: Date;
  latitude: number | null;
  longitude: number | null;
  embedding: number[] | null;
  imageVisualSummaries: string[];
  imageEmbeddings: number[][];
  extraAttributes: Array<{ key: string; value: string }>;
}

export interface SignalBreakdown {
  imageSimilarity: number;
  descriptionSimilarity: number;
  attributeSimilarity: number;
  locationSimilarity: number;
  timeSimilarity: number;
  distanceKm: number | null;
  timeDiffHours: number;
}

export interface ComputedMatchResult {
  confidenceScore: number;
  categoryTier: MatchTier;
  signals: SignalBreakdown;
  deterministicExplanation: string;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) {
    return 0;
  }
  const cos = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, cos));
}

function tokenize(text: string): Set<string> {
  const stopWords = new Set([
    "the",
    "and",
    "for",
    "with",
    "was",
    "lost",
    "found",
    "near",
    "this",
    "that",
    "have",
    "has",
    "from",
    "into",
    "item",
  ]);
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !stopWords.has(t));
  return new Set(tokens);
}

export function lexicalSimilarity(textA: string, textB: string): number {
  const setA = tokenize(textA);
  const setB = tokenize(textB);
  if (setA.size === 0 || setB.size === 0) {
    return 0;
  }
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) {
      intersection += 1;
    }
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function normalizeString(val: string | null | undefined): string {
  return (val ?? "").trim().toLowerCase();
}

export function computeAttributeSimilarity(
  lost: MatchCandidateItem,
  found: MatchCandidateItem
): number {
  const scores: number[] = [];

  const lostBrand = normalizeString(lost.brand);
  const foundBrand = normalizeString(found.brand);
  if (lostBrand && foundBrand) {
    scores.push(
      lostBrand === foundBrand
        ? 1
        : lostBrand.includes(foundBrand) || foundBrand.includes(lostBrand)
          ? 0.7
          : 0
    );
  }

  const lostModel = normalizeString(lost.model);
  const foundModel = normalizeString(found.model);
  if (lostModel && foundModel) {
    scores.push(
      lostModel === foundModel
        ? 1
        : lostModel.includes(foundModel) || foundModel.includes(lostModel)
          ? 0.75
          : 0.1
    );
  }

  const lostColor = normalizeString(lost.color);
  const foundColor = normalizeString(found.color);
  if (lostColor && foundColor) {
    scores.push(
      lostColor === foundColor
        ? 1
        : lostColor.includes(foundColor) || foundColor.includes(lostColor)
          ? 0.75
          : 0
    );
  }

  // Compare extracted attributes by key
  const lostMap = new Map(
    lost.extraAttributes.map((a) => [normalizeString(a.key), normalizeString(a.value)])
  );
  const foundMap = new Map(
    found.extraAttributes.map((a) => [normalizeString(a.key), normalizeString(a.value)])
  );

  for (const [key, lostVal] of lostMap.entries()) {
    const foundVal = foundMap.get(key);
    if (foundVal && lostVal) {
      scores.push(
        lostVal === foundVal
          ? 1
          : lexicalSimilarity(lostVal, foundVal)
      );
    }
  }

  if (scores.length === 0) {
    return 0.35; // Neutral baseline when neither item specifies brand/model/color
  }

  const avg = scores.reduce((sum, s) => sum + s, 0) / scores.length;
  return Math.max(0, Math.min(1, avg));
}

export function computeLocationSimilarity(
  lost: MatchCandidateItem,
  found: MatchCandidateItem,
  maxRadiusKm = 50
): { score: number; distanceKm: number | null } {
  if (
    !isValidCoordinates(lost.latitude, lost.longitude) ||
    !isValidCoordinates(found.latitude, found.longitude)
  ) {
    return { score: 0.3, distanceKm: null };
  }

  const distanceKm = haversineDistanceKm(
    lost.latitude!,
    lost.longitude!,
    found.latitude!,
    found.longitude!
  );

  if (distanceKm <= 0.5) {
    return { score: 1, distanceKm };
  }
  if (distanceKm >= maxRadiusKm) {
    return { score: 0, distanceKm };
  }
  // Exponential decay over distance
  const score = Math.exp(-distanceKm / (maxRadiusKm * 0.3));
  return { score: Math.max(0, Math.min(1, score)), distanceKm };
}

export function computeTimeSimilarity(
  lostAt: Date,
  foundAt: Date
): { score: number; timeDiffHours: number } {
  const diffMs = foundAt.getTime() - lostAt.getTime();
  const diffHours = diffMs / (1000 * 60 * 60);

  // Allow up to 12 hours negative skew for approximate user recall or timezone entry
  if (diffHours < -12) {
    // Found significantly before it was reported lost -> very unlikely
    return { score: 0.05, timeDiffHours: Math.abs(diffHours) };
  }

  const absHours = Math.max(0, diffHours);
  if (absHours <= 6) {
    return { score: 1, timeDiffHours: absHours };
  }
  if (absHours <= 48) {
    return { score: 0.85, timeDiffHours: absHours };
  }
  if (absHours <= 168) {
    // 7 days
    return { score: 0.65, timeDiffHours: absHours };
  }
  if (absHours <= 720) {
    // 30 days
    return { score: 0.4, timeDiffHours: absHours };
  }
  return { score: 0.15, timeDiffHours: absHours };
}

export function classifyMatchTier(confidenceScore: number): MatchTier {
  if (confidenceScore >= 85) {
    return "STRONG";
  }
  if (confidenceScore >= 65) {
    return "PROMISING";
  }
  if (confidenceScore >= 40) {
    return "WEAK";
  }
  return "BELOW_THRESHOLD";
}

export function evaluateCandidateMatch(
  lost: MatchCandidateItem,
  found: MatchCandidateItem,
  weights: MatchWeights = DEFAULT_MATCH_WEIGHTS
): ComputedMatchResult {
  // Incompatible category check
  if (lost.categoryId !== found.categoryId) {
    return {
      confidenceScore: 0,
      categoryTier: "BELOW_THRESHOLD",
      signals: {
        imageSimilarity: 0,
        descriptionSimilarity: 0,
        attributeSimilarity: 0,
        locationSimilarity: 0,
        timeSimilarity: 0,
        distanceKm: null,
        timeDiffHours: Math.abs(
          (found.eventAt.getTime() - lost.eventAt.getTime()) / (1000 * 60 * 60)
        ),
      },
      deterministicExplanation: "Excluded due to incompatible item categories.",
    };
  }

  // 1. Image similarity (30%)
  let imageSim = 0;
  let hasImageSignal = false;
  if (lost.imageEmbeddings.length > 0 && found.imageEmbeddings.length > 0) {
    hasImageSignal = true;
    for (const embA of lost.imageEmbeddings) {
      for (const embB of found.imageEmbeddings) {
        imageSim = Math.max(imageSim, cosineSimilarity(embA, embB));
      }
    }
  } else if (
    lost.imageVisualSummaries.length > 0 &&
    found.imageVisualSummaries.length > 0
  ) {
    hasImageSignal = true;
    imageSim = lexicalSimilarity(
      lost.imageVisualSummaries.join(" "),
      found.imageVisualSummaries.join(" ")
    );
  }

  // 2. Description semantic similarity (25%)
  let descSim = 0;
  const lostText = `${lost.title} ${lost.description} ${lost.distinguishingFeatures ?? ""}`;
  const foundText = `${found.title} ${found.description} ${found.distinguishingFeatures ?? ""}`;
  if (lost.embedding && found.embedding) {
    const vecSim = cosineSimilarity(lost.embedding, found.embedding);
    const lexSim = lexicalSimilarity(lostText, foundText);
    descSim = 0.75 * vecSim + 0.25 * lexSim;
  } else {
    descSim = lexicalSimilarity(lostText, foundText);
  }

  // 3. Attribute similarity (20%)
  const attrSim = computeAttributeSimilarity(lost, found);

  // 4. Geographic proximity (15%)
  const { score: locSim, distanceKm } = computeLocationSimilarity(lost, found);

  // 5. Time proximity (10%)
  const { score: timeSim, timeDiffHours } = computeTimeSimilarity(
    lost.eventAt,
    found.eventAt
  );

  // Weighted aggregation (rebalance image weight into description/attributes if neither item has images)
  let effectiveWeights = { ...weights };
  if (!hasImageSignal) {
    const redistributed = weights.image;
    effectiveWeights = {
      image: 0,
      description: weights.description + redistributed * 0.6,
      attribute: weights.attribute + redistributed * 0.4,
      location: weights.location,
      time: weights.time,
    };
  }

  const totalWeight =
    effectiveWeights.image +
    effectiveWeights.description +
    effectiveWeights.attribute +
    effectiveWeights.location +
    effectiveWeights.time;

  const rawScore =
    (imageSim * effectiveWeights.image +
      descSim * effectiveWeights.description +
      attrSim * effectiveWeights.attribute +
      locSim * effectiveWeights.location +
      timeSim * effectiveWeights.time) /
    (totalWeight || 1);

  const rawConfidenceScore = Math.round(rawScore * 1000) / 10;
  // Text and metadata alone cannot distinguish identical products well enough for a strong tier.
  const confidenceScore =
    !hasImageSignal && rawConfidenceScore >= 85
      ? 84.9
      : rawConfidenceScore;
  const categoryTier = classifyMatchTier(confidenceScore);

  const parts: string[] = [
    `Overall match score ${confidenceScore.toFixed(1)}% (${categoryTier}).`,
    `Description similarity ${(descSim * 100).toFixed(0)}%, attribute alignment ${(attrSim * 100).toFixed(0)}%.`,
  ];
  if (hasImageSignal) {
    parts.push(`Visual similarity ${(imageSim * 100).toFixed(0)}%.`);
  }
  if (distanceKm !== null) {
    parts.push(`Locations are ${distanceKm.toFixed(2)} km apart.`);
  }
  parts.push(`Reported ${timeDiffHours.toFixed(1)} hours apart.`);

  return {
    confidenceScore,
    categoryTier,
    signals: {
      imageSimilarity: Math.round(imageSim * 1000) / 10,
      descriptionSimilarity: Math.round(descSim * 1000) / 10,
      attributeSimilarity: Math.round(attrSim * 1000) / 10,
      locationSimilarity: Math.round(locSim * 1000) / 10,
      timeSimilarity: Math.round(timeSim * 1000) / 10,
      distanceKm,
      timeDiffHours,
    },
    deterministicExplanation: parts.join(" "),
  };
}
