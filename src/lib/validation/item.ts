import { z } from "zod";

export const reportIdempotencyKeySchema = z.string().uuid();

const baseItemSchema = z.object({
  title: z.string().trim().min(3, "Title must be at least 3 characters").max(120),
  categoryId: z.string().trim().min(1, "Category is required"),
  description: z
    .string()
    .trim()
    .min(10, "Please provide a detailed description (at least 10 characters)")
    .max(2000),
  privateDetails: z.string().trim().max(1000).optional(),
  brand: z.string().trim().max(80).optional(),
  model: z.string().trim().max(80).optional(),
  color: z.string().trim().max(60).optional(),
  distinguishingFeatures: z.string().trim().max(1000).optional(),
  eventAt: z.string().datetime({ message: "Valid ISO UTC date/time is required" }),
  locationDescription: z
    .string()
    .trim()
    .min(3, "Location description is required")
    .max(300),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  formattedAddress: z.string().trim().max(300).optional(),
  placeId: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  country: z.string().trim().max(100).optional(),
  imageIds: z.array(z.string().trim()).max(6).optional(),
  contactPreference: z.enum(["IN_APP", "EMAIL", "PHONE"]).default("IN_APP"),
});

export const createLostItemSchema = baseItemSchema.extend({
  rewardAmount: z.number().min(0).max(100000).nullable().optional(),
  rewardCurrency: z.string().trim().max(10).optional(),
});

export const createFoundItemSchema = baseItemSchema.extend({
  storageInfo: z.string().trim().max(300).optional(),
});

export const updateItemSchema = baseItemSchema.partial().extend({
  status: z.enum(["OPEN", "CLOSED"]).optional(),
});

export const itemSearchSchema = z.object({
  q: z.string().trim().max(200).optional(),
  itemType: z.enum(["LOST", "FOUND"]).optional(),
  categoryId: z.string().trim().optional(),
  color: z.string().trim().optional(),
  brand: z.string().trim().optional(),
  status: z
    .enum(["OPEN", "MATCHED", "VERIFICATION_PENDING", "RECOVERED", "CLOSED"])
    .optional(),
  dateFrom: z.string().optional(),
  dateTo: z.string().optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(0.5).max(500).optional(),
  sort: z.enum(["newest", "oldest", "eventAt"]).default("newest"),
  page: z.string().optional(),
  limit: z.string().optional(),
});
