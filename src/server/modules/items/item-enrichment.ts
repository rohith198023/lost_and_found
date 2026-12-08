import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { logger } from "@/lib/logging/logger";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { storageProvider } from "@/server/integrations/storage-provider";
import { runMatchingForItem } from "@/server/modules/matching/matching.service";

export async function enrichItemWithAIAndRunMatching(
  itemId: string,
  correlationId?: string
): Promise<void> {
  const job = await prisma.backgroundJob.create({
    data: {
      jobType: "ANALYZE_ITEM",
      payloadJson: { itemId },
      status: "RUNNING",
      attempts: 1,
    },
  });

  try {
    const item = await prisma.item.findUnique({
      where: { id: itemId },
      include: { images: true },
    });
    if (!item) {
      await prisma.backgroundJob.update({
        where: { id: job.id },
        data: { status: "COMPLETED", completedAt: new Date() },
      });
      return;
    }

    if (geminiProvider.isConfigured()) {
      const [descAttr, embedding] = await Promise.all([
        geminiProvider.analyzeDescription(
          item.title,
          item.description,
          item.itemType
        ),
        geminiProvider.generateEmbedding(
          `${item.title}. ${item.description}. Brand: ${item.brand ?? ""}. Model: ${item.model ?? ""}. Color: ${item.color ?? ""}. ${item.distinguishingFeatures ?? ""}`
        ),
      ]);

      const extraAttrs: Array<{
        itemId: string;
        key: string;
        value: string;
        confidence: number;
        source: "AI_TEXT";
      }> = [];

      if (descAttr) {
        if (descAttr.material) {
          extraAttrs.push({
            itemId,
            key: "material",
            value: descAttr.material,
            confidence: 0.85,
            source: "AI_TEXT",
          });
        }
        if (descAttr.shape) {
          extraAttrs.push({
            itemId,
            key: "shape",
            value: descAttr.shape,
            confidence: 0.85,
            source: "AI_TEXT",
          });
        }
        for (const feat of descAttr.distinguishingFeatures.slice(0, 5)) {
          extraAttrs.push({
            itemId,
            key: "feature",
            value: feat,
            confidence: 0.8,
            source: "AI_TEXT",
          });
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.item.update({
          where: { id: itemId },
          data: {
            brand: item.brand || descAttr?.brand || null,
            model: item.model || descAttr?.model || null,
            color: item.color || descAttr?.color || null,
            aiSummary: descAttr?.summary || null,
            aiAttributesJson: (descAttr ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            embeddingJson: (embedding ?? undefined) as
              | Prisma.InputJsonValue
              | undefined,
            aiProcessedAt: new Date(),
          },
        });

        if (extraAttrs.length > 0) {
          await tx.itemAttribute.createMany({ data: extraAttrs });
        }
      });

      // Analyze images with Gemini multimodal vision
      for (const img of item.images) {
        if (img.aiVisualSummary) continue;
        const buf = await storageProvider.readImage(img.storageKey);
        if (!buf) continue;
        const vision = await geminiProvider.analyzeImage(
          buf,
          img.mimeType,
          item.title
        );
        if (vision) {
          const imgEmb = await geminiProvider.generateEmbedding(
            `${vision.objectCategory ?? ""} ${vision.brand ?? ""} ${vision.color ?? ""} ${vision.summary} ${vision.visualCharacteristics.join(", ")}`
          );
          await prisma.itemImage.update({
            where: { id: img.id },
            data: {
              aiVisualSummary: vision.summary,
              aiExtractedJson: vision as unknown as Prisma.InputJsonValue,
              embeddingJson: (imgEmb ?? undefined) as
                | Prisma.InputJsonValue
                | undefined,
            },
          });
        }
      }
    }

    await runMatchingForItem(itemId, correlationId);

    await prisma.backgroundJob.update({
      where: { id: job.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
  } catch (error) {
    logger.error("AI enrichment & matching background job failed", {
      module: "ItemService",
      itemId,
      correlationId,
      error: error instanceof Error ? error.message : String(error),
    });
    await prisma.backgroundJob.update({
      where: { id: job.id },
      data: {
        status: "FAILED",
        lastError: error instanceof Error ? error.message : String(error),
      },
    });
  }
}
