import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { logger } from "@/lib/logging/logger";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createNotification } from "@/server/modules/notifications/notification.service";
import {
  DEFAULT_MATCH_WEIGHTS,
  MATCHING_ALGORITHM_VERSION,
  evaluateCandidateMatch,
  type MatchCandidateItem,
} from "./matching.engine";

function parseEmbedding(json: Prisma.JsonValue | null | undefined): number[] | null {
  if (!Array.isArray(json)) {
    return null;
  }
  const nums = json.filter((v): v is number => typeof v === "number");
  return nums.length > 0 ? nums : null;
}

function toCandidateItem(item: {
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
  embeddingJson: Prisma.JsonValue | null;
  images: Array<{
    aiVisualSummary: string | null;
    embeddingJson: Prisma.JsonValue | null;
  }>;
  attributes: Array<{ key: string; value: string }>;
}): MatchCandidateItem {
  return {
    id: item.id,
    itemType: item.itemType,
    categoryId: item.categoryId,
    title: item.title,
    description: item.description,
    brand: item.brand,
    model: item.model,
    color: item.color,
    distinguishingFeatures: item.distinguishingFeatures,
    eventAt: item.eventAt,
    latitude: item.latitude,
    longitude: item.longitude,
    embedding: parseEmbedding(item.embeddingJson),
    imageVisualSummaries: item.images
      .map((img) => img.aiVisualSummary)
      .filter((s): s is string => Boolean(s)),
    imageEmbeddings: item.images
      .map((img) => parseEmbedding(img.embeddingJson))
      .filter((e): e is number[] => Boolean(e)),
    extraAttributes: item.attributes,
  };
}

export async function runMatchingForItem(
  itemId: string,
  correlationId?: string
): Promise<{ matchesCreatedOrUpdated: number }> {
  const sourceItem = await prisma.item.findUnique({
    where: { id: itemId },
    include: {
      images: true,
      attributes: true,
    },
  });

  if (
    !sourceItem ||
    sourceItem.status === "RECOVERED" ||
    sourceItem.status === "CLOSED" ||
    sourceItem.status === "REMOVED" ||
    sourceItem.status === "FLAGGED"
  ) {
    return { matchesCreatedOrUpdated: 0 };
  }

  const oppositeType = sourceItem.itemType === "LOST" ? "FOUND" : "LOST";

  // Pre-filter in PostgreSQL before expensive scoring: same category, open/matched, different owner
  const candidates = await prisma.item.findMany({
    where: {
      itemType: oppositeType,
      categoryId: sourceItem.categoryId,
      status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] },
      visibility: "PUBLIC",
      ownerId: { not: sourceItem.ownerId },
    },
    include: {
      images: true,
      attributes: true,
    },
    take: 50,
    orderBy: { createdAt: "desc" },
  });

  const sourceCandidate = toCandidateItem(sourceItem);
  const scoredMatches = candidates
    .map((cand) => {
      const targetCandidate = toCandidateItem(cand);
      const lostItem = sourceItem.itemType === "LOST" ? sourceItem : cand;
      const foundItem = sourceItem.itemType === "FOUND" ? sourceItem : cand;
      const lostCand =
        sourceItem.itemType === "LOST" ? sourceCandidate : targetCandidate;
      const foundCand =
        sourceItem.itemType === "FOUND" ? sourceCandidate : targetCandidate;

      const computed = evaluateCandidateMatch(
        lostCand,
        foundCand,
        DEFAULT_MATCH_WEIGHTS
      );

      return { lostItem, foundItem, computed };
    })
    .filter((entry) => entry.computed.categoryTier !== "BELOW_THRESHOLD");

  // Generate AI explanations in bounded concurrent batches (size 3) for Strong/Promising matches
  const aiExplanations = new Map<string, string>();
  if (geminiProvider.isConfigured()) {
    const qualifying = scoredMatches.filter(
      ({ computed }) =>
        computed.categoryTier === "STRONG" ||
        computed.categoryTier === "PROMISING"
    );
    const BATCH_SIZE = 3;
    for (let i = 0; i < qualifying.length; i += BATCH_SIZE) {
      const batch = qualifying.slice(i, i + BATCH_SIZE);
      const results = await Promise.allSettled(
        batch.map(({ lostItem, foundItem, computed }) =>
          geminiProvider
            .generateMatchExplanation({
              lostTitle: lostItem.title,
              lostDescription: lostItem.description,
              foundTitle: foundItem.title,
              foundDescription: foundItem.description,
              confidenceScore: computed.confidenceScore,
              signals: computed.signals,
              distanceKm: computed.signals.distanceKm,
              timeDiffHours: computed.signals.timeDiffHours,
            })
            .then((text) => ({
              key: `${lostItem.id}:${foundItem.id}`,
              text,
            }))
        )
      );
      for (const res of results) {
        if (res.status === "fulfilled" && res.value.text) {
          aiExplanations.set(res.value.key, res.value.text);
        }
      }
    }
  }

  let count = 0;

  for (const { lostItem, foundItem, computed } of scoredMatches) {
    const explanation =
      aiExplanations.get(`${lostItem.id}:${foundItem.id}`) ??
      computed.deterministicExplanation;

    const match = await prisma.$transaction(async (tx) => {
      const upserted = await tx.match.upsert({
        where: {
          lostItemId_foundItemId: {
            lostItemId: lostItem.id,
            foundItemId: foundItem.id,
          },
        },
        update: {
          confidenceScore: computed.confidenceScore,
          imageSimilarity: computed.signals.imageSimilarity,
          descriptionSimilarity: computed.signals.descriptionSimilarity,
          attributeSimilarity: computed.signals.attributeSimilarity,
          locationSimilarity: computed.signals.locationSimilarity,
          timeSimilarity: computed.signals.timeSimilarity,
          algorithmVersion: MATCHING_ALGORITHM_VERSION,
          explanation,
          categoryTier: computed.categoryTier,
        },
        create: {
          lostItemId: lostItem.id,
          foundItemId: foundItem.id,
          confidenceScore: computed.confidenceScore,
          imageSimilarity: computed.signals.imageSimilarity,
          descriptionSimilarity: computed.signals.descriptionSimilarity,
          attributeSimilarity: computed.signals.attributeSimilarity,
          locationSimilarity: computed.signals.locationSimilarity,
          timeSimilarity: computed.signals.timeSimilarity,
          algorithmVersion: MATCHING_ALGORITHM_VERSION,
          explanation,
          categoryTier: computed.categoryTier,
          status: "POTENTIAL",
        },
      });

      // Replace evidence entries for latest calculation
      await tx.matchEvidence.deleteMany({ where: { matchId: upserted.id } });
      await tx.matchEvidence.createMany({
        data: [
          {
            matchId: upserted.id,
            signalType: "IMAGE",
            score: computed.signals.imageSimilarity,
            weight: DEFAULT_MATCH_WEIGHTS.image,
            summary: `Visual similarity score: ${computed.signals.imageSimilarity}%`,
          },
          {
            matchId: upserted.id,
            signalType: "DESCRIPTION",
            score: computed.signals.descriptionSimilarity,
            weight: DEFAULT_MATCH_WEIGHTS.description,
            summary: `Semantic description similarity: ${computed.signals.descriptionSimilarity}%`,
          },
          {
            matchId: upserted.id,
            signalType: "ATTRIBUTE",
            score: computed.signals.attributeSimilarity,
            weight: DEFAULT_MATCH_WEIGHTS.attribute,
            summary: `Brand, model, color & attribute alignment: ${computed.signals.attributeSimilarity}%`,
          },
          {
            matchId: upserted.id,
            signalType: "LOCATION",
            score: computed.signals.locationSimilarity,
            weight: DEFAULT_MATCH_WEIGHTS.location,
            summary:
              computed.signals.distanceKm !== null
                ? `Geographic distance: ${computed.signals.distanceKm.toFixed(2)} km`
                : "Coordinates not provided; baseline location score applied.",
          },
          {
            matchId: upserted.id,
            signalType: "TIME",
            score: computed.signals.timeSimilarity,
            weight: DEFAULT_MATCH_WEIGHTS.time,
            summary: `Time difference: ${computed.signals.timeDiffHours.toFixed(1)} hours`,
          },
        ],
      });

      return upserted;
    });

    count += 1;

    if (
      computed.categoryTier === "STRONG" ||
      computed.categoryTier === "PROMISING"
    ) {
      await Promise.all([
        createNotification({
          userId: lostItem.ownerId,
          type: "POTENTIAL_MATCH",
          title: `Potential match found (${computed.confidenceScore.toFixed(0)}%)`,
          message: `A found item "${foundItem.title}" may match your lost "${lostItem.title}".`,
          linkUrl: `/matches?highlight=${match.id}`,
          dedupeKey: `match:${match.id}:lost:${lostItem.ownerId}`,
        }),
        createNotification({
          userId: foundItem.ownerId,
          type: "POTENTIAL_MATCH",
          title: `Potential owner match (${computed.confidenceScore.toFixed(0)}%)`,
          message: `Your found item "${foundItem.title}" may match a lost report for "${lostItem.title}".`,
          linkUrl: `/matches?highlight=${match.id}`,
          dedupeKey: `match:${match.id}:found:${foundItem.ownerId}`,
        }),
      ]);
    }
  }

  logger.info("Matching run completed for item", {
    module: "MatchingService",
    itemId,
    matchesCreatedOrUpdated: count,
    correlationId,
  });

  await recordAuditLog({
    actorType: "AI_AGENT",
    action: "MATCHING_ENGINE_EXECUTED",
    entityType: "Item",
    entityId: itemId,
    correlationId,
    metadata: {
      algorithmVersion: MATCHING_ALGORITHM_VERSION,
      candidatesEvaluated: candidates.length,
      matchesCreatedOrUpdated: count,
    },
  });

  return { matchesCreatedOrUpdated: count };
}
