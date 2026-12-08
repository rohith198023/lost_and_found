import { createHash } from "node:crypto";
import type { ItemType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
import { logger } from "@/lib/logging/logger";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utilities/errors";
import { haversineDistanceKm, isValidCoordinates } from "@/lib/utilities/geo";
import {
  buildPaginatedResult,
  parsePagination,
  type PaginatedResult,
} from "@/lib/utilities/pagination";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { googleMapsLocationProvider } from "@/server/integrations/maps-provider";
import { storageProvider } from "@/server/integrations/storage-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { runMatchingForItem } from "@/server/modules/matching/matching.service";

const reportItemInclude = {
  owner: { select: { name: true } },
  category: { select: { name: true, slug: true } },
  images: true,
  attributes: true,
  location: { select: { city: true, state: true, country: true } },
} satisfies Prisma.ItemInclude;

export interface PublicItemView {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  privateDetails?: string | null;
  itemType: ItemType;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  distinguishingFeatures: string | null;
  status: string;
  eventAt: Date;
  latitude: number | null;
  longitude: number | null;
  locationDescription: string;
  storageInfo: string | null;
  rewardAmount: number | null;
  rewardCurrency: string | null;
  contactPreference: string;
  aiSummary: string | null;
  isSeedData: boolean;
  createdAt: Date;
  updatedAt: Date;
  images: Array<{
    id: string;
    url: string;
    isPrimary: boolean;
    aiVisualSummary: string | null;
  }>;
  attributes: Array<{
    key: string;
    value: string;
    source: string;
  }>;
}

export function toPublicItemView(
  item: {
    id: string;
    ownerId: string;
    title: string;
    description: string;
    privateDetails: string | null;
    itemType: ItemType;
    categoryId: string;
    brand: string | null;
    model: string | null;
    color: string | null;
    distinguishingFeatures: string | null;
    status: string;
    eventAt: Date;
    latitude: number | null;
    longitude: number | null;
    locationDescription: string;
    location: {
      city: string | null;
      state: string | null;
      country: string | null;
    } | null;
    storageInfo: string | null;
    rewardAmount: number | null;
    rewardCurrency: string | null;
    contactPreference: string;
    aiSummary: string | null;
    isSeedData: boolean;
    createdAt: Date;
    updatedAt: Date;
    owner: { name: string };
    category: { name: string; slug: string };
    images: Array<{
      id: string;
      url: string;
      isPrimary: boolean;
      aiVisualSummary: string | null;
    }>;
    attributes: Array<{
      key: string;
      value: string;
      source: string;
    }>;
  },
  includePrivate: boolean
): PublicItemView {
  return {
    id: item.id,
    ownerId: item.ownerId,
    ownerName: item.owner.name,
    title: item.title,
    description: item.description,
    ...(includePrivate ? { privateDetails: item.privateDetails } : {}),
    itemType: item.itemType,
    categoryId: item.categoryId,
    categoryName: item.category.name,
    categorySlug: item.category.slug,
    brand: item.brand,
    model: item.model,
    color: item.color,
    distinguishingFeatures: item.distinguishingFeatures,
    status: item.status,
    eventAt: item.eventAt,
    latitude: includePrivate
      ? item.latitude
      : item.latitude === null
        ? null
        : Number(item.latitude.toFixed(2)),
    longitude: includePrivate
      ? item.longitude
      : item.longitude === null
        ? null
        : Number(item.longitude.toFixed(2)),
    locationDescription: includePrivate
      ? item.locationDescription
      : [
          item.location?.city,
          item.location?.state,
          item.location?.country,
        ]
          .filter(Boolean)
          .join(", ") || "Approximate area",
    storageInfo: includePrivate ? item.storageInfo : null,
    rewardAmount: item.rewardAmount,
    rewardCurrency: item.rewardCurrency,
    contactPreference: item.contactPreference,
    aiSummary: item.aiSummary,
    isSeedData: item.isSeedData,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    images: item.images.map((img) => ({
      id: img.id,
      url: img.url,
      isPrimary: img.isPrimary,
      aiVisualSummary: img.aiVisualSummary,
    })),
    attributes: item.attributes.map((attr) => ({
      key: attr.key,
      value: attr.value,
      source: attr.source,
    })),
  };
}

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

export async function createItemReport(
  ownerId: string,
  itemType: ItemType,
  input: {
    title: string;
    categoryId: string;
    description: string;
    privateDetails?: string;
    brand?: string;
    model?: string;
    color?: string;
    distinguishingFeatures?: string;
    eventAt: string;
    locationDescription: string;
    latitude?: number | null;
    longitude?: number | null;
    formattedAddress?: string;
    placeId?: string;
    city?: string;
    country?: string;
    storageInfo?: string;
    rewardAmount?: number | null;
    rewardCurrency?: string;
    contactPreference: "IN_APP" | "EMAIL" | "PHONE";
    imageIds?: string[];
  },
  meta: {
    correlationId: string;
    ipAddress: string;
    idempotencyKey: string;
  }
): Promise<{ item: PublicItemView; created: boolean }> {
  const submissionFingerprint = createHash("sha256")
    .update(JSON.stringify({ itemType, input }))
    .digest("hex");

  const existingReport = await prisma.item.findUnique({
    where: {
      ownerId_submissionKey: {
        ownerId,
        submissionKey: meta.idempotencyKey,
      },
    },
    include: reportItemInclude,
  });
  if (existingReport) {
    if (existingReport.submissionFingerprint !== submissionFingerprint) {
      throw new ConflictError(
        "This idempotency key has already been used for a different report."
      );
    }
    return { item: toPublicItemView(existingReport, true), created: false };
  }

  let lat = input.latitude ?? null;
  let lng = input.longitude ?? null;
  let formattedAddress = input.formattedAddress ?? input.locationDescription;
  let placeId = input.placeId ?? null;
  let city = input.city ?? null;
  let country = input.country ?? null;

  // Geocode on server if coordinates weren't supplied by Places Autocomplete
  if (!isValidCoordinates(lat, lng) && googleMapsLocationProvider.isConfigured()) {
    const geo = await googleMapsLocationProvider.geocodeAddress(
      input.locationDescription
    );
    if (geo) {
      lat = geo.latitude;
      lng = geo.longitude;
      formattedAddress = geo.formattedAddress;
      placeId = geo.placeId;
      city = geo.city;
      country = geo.country;
    }
  }

  const imageIds = [...new Set(input.imageIds ?? [])];

  let created: Prisma.ItemGetPayload<{ include: typeof reportItemInclude }>;
  try {
    created = await prisma.$transaction(
      async (tx) => {
        const item = await tx.item.create({
          data: {
            ownerId,
            submissionKey: meta.idempotencyKey,
            submissionFingerprint,
            itemType,
            title: input.title,
            categoryId: input.categoryId,
            description: input.description,
            privateDetails: input.privateDetails ?? null,
            brand: input.brand ?? null,
            model: input.model ?? null,
            color: input.color ?? null,
            distinguishingFeatures: input.distinguishingFeatures ?? null,
            eventAt: new Date(input.eventAt),
            locationDescription: input.locationDescription,
            latitude: lat,
            longitude: lng,
            storageInfo: input.storageInfo ?? null,
            rewardAmount: input.rewardAmount ?? null,
            rewardCurrency: input.rewardCurrency ?? "USD",
            contactPreference: input.contactPreference,
            status: "OPEN",
            visibility: "PUBLIC",
          },
        });

        if (isValidCoordinates(lat, lng)) {
          await tx.itemLocation.create({
            data: {
              itemId: item.id,
              formattedAddress,
              placeId,
              city,
              country,
              latitude: lat!,
              longitude: lng!,
            },
          });
        }

        if (imageIds.length > 0) {
          const reassignedImages = await tx.itemImage.updateMany({
            where: {
              id: { in: imageIds },
              item: { is: { ownerId } },
            },
            data: { itemId: item.id },
          });
          if (reassignedImages.count !== imageIds.length) {
            throw new ForbiddenError(
              "You can only reuse images attached to your own items."
            );
          }
        }

        return tx.item.findUniqueOrThrow({
          where: { id: item.id },
          include: reportItemInclude,
        });
      },
      { maxWait: 15000, timeout: 20000 }
    );
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "P2002"
    ) {
      const concurrentReport = await prisma.item.findUnique({
        where: {
          ownerId_submissionKey: {
            ownerId,
            submissionKey: meta.idempotencyKey,
          },
        },
        include: reportItemInclude,
      });
      if (concurrentReport) {
        if (concurrentReport.submissionFingerprint !== submissionFingerprint) {
          throw new ConflictError(
            "This idempotency key has already been used for a different report."
          );
        }
        return { item: toPublicItemView(concurrentReport, true), created: false };
      }
    }
    throw error;
  }

  await recordAuditLog({
    actorId: ownerId,
    actorType: "USER",
    action: itemType === "LOST" ? "LOST_ITEM_REPORTED" : "FOUND_ITEM_REPORTED",
    entityType: "Item",
    entityId: created.id,
    correlationId: meta.correlationId,
    ipAddress: meta.ipAddress,
  });

  // Trigger asynchronous AI enrichment & matching without blocking HTTP response
  void enrichItemWithAIAndRunMatching(created.id, meta.correlationId);

  return { item: toPublicItemView(created, true), created: true };
}

export async function searchItems(params: {
  q?: string;
  itemType?: "LOST" | "FOUND";
  categoryId?: string;
  color?: string;
  brand?: string;
  status?: string;
  dateFrom?: string;
  dateTo?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  sort?: "newest" | "oldest" | "eventAt";
  page?: string;
  limit?: string;
  viewerId?: string | null;
  viewerRole?: string | null;
}): Promise<PaginatedResult<PublicItemView>> {
  const pagination = parsePagination(params.page, params.limit, 12, 50);

  const where: Prisma.ItemWhereInput = {
    visibility: "PUBLIC",
    status: params.status
      ? (params.status as Prisma.EnumItemStatusFilter["equals"])
      : { notIn: ["REMOVED", "FLAGGED"] },
  };

  if (params.itemType) where.itemType = params.itemType;
  if (params.categoryId) where.categoryId = params.categoryId;
  if (params.color) {
    where.color = { contains: params.color, mode: "insensitive" };
  }
  if (params.brand) {
    where.brand = { contains: params.brand, mode: "insensitive" };
  }
  if (params.dateFrom || params.dateTo) {
    where.eventAt = {
      ...(params.dateFrom ? { gte: new Date(params.dateFrom) } : {}),
      ...(params.dateTo ? { lte: new Date(params.dateTo) } : {}),
    };
  }
  if (params.q) {
    where.OR = [
      { title: { contains: params.q, mode: "insensitive" } },
      { description: { contains: params.q, mode: "insensitive" } },
      { brand: { contains: params.q, mode: "insensitive" } },
      { model: { contains: params.q, mode: "insensitive" } },
      { locationDescription: { contains: params.q, mode: "insensitive" } },
    ];
  }

  const orderBy: Prisma.ItemOrderByWithRelationInput =
    params.sort === "oldest"
      ? { createdAt: "asc" }
      : params.sort === "eventAt"
        ? { eventAt: "desc" }
        : { createdAt: "desc" };

  const [rows, total] = await Promise.all([
    prisma.item.findMany({
      where,
      include: {
        owner: { select: { name: true } },
        category: { select: { name: true, slug: true } },
        images: true,
        attributes: true,
        location: { select: { city: true, state: true, country: true } },
      },
      orderBy,
      skip: pagination.skip,
      take: pagination.limit,
    }),
    prisma.item.count({ where }),
  ]);

  let filtered = rows;
  if (
    isValidCoordinates(params.lat, params.lng) &&
    typeof params.radiusKm === "number"
  ) {
    filtered = rows.filter((r) => {
      if (!isValidCoordinates(r.latitude, r.longitude)) return false;
      return (
        haversineDistanceKm(
          params.lat!,
          params.lng!,
          r.latitude!,
          r.longitude!
        ) <= params.radiusKm!
      );
    });
  }

  const views = filtered.map((item) =>
    toPublicItemView(
      item,
      params.viewerRole === "ADMIN" || item.ownerId === params.viewerId
    )
  );

  return buildPaginatedResult(views, total, pagination);
}

export async function getItemById(
  itemId: string,
  viewerId?: string | null,
  viewerRole?: string | null
): Promise<PublicItemView> {
  const item = await prisma.item.findUnique({
    where: { id: itemId },
    include: {
      owner: { select: { name: true } },
      category: { select: { name: true, slug: true } },
      images: true,
      attributes: true,
      location: { select: { city: true, state: true, country: true } },
    },
  });

  if (!item || item.status === "REMOVED") {
    throw new NotFoundError("Item report not found.");
  }

  const isPrivileged =
    viewerRole === "ADMIN" || (viewerId !== null && item.ownerId === viewerId);

  if (item.visibility !== "PUBLIC" && !isPrivileged) {
    throw new ForbiddenError("You do not have access to this item.");
  }

  return toPublicItemView(item, isPrivileged);
}
