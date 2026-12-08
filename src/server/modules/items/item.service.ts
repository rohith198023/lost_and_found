import { createHash } from "node:crypto";
import type { ItemType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/database/prisma";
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
import { googleMapsLocationProvider } from "@/server/integrations/maps-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { enrichItemWithAIAndRunMatching } from "./item-enrichment";
import {
  reportItemInclude,
  toPublicItemView,
  type PublicItemView,
} from "./item-view";

export { enrichItemWithAIAndRunMatching, toPublicItemView };
export type { PublicItemView };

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
      include: reportItemInclude,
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
    include: reportItemInclude,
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
