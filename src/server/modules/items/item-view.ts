import type { ItemType, Prisma } from "@prisma/client";

export const reportItemInclude = {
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
