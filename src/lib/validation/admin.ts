import { z } from "zod";

export const updateUserAdminSchema = z.object({
  role: z.enum(["USER", "ADMIN"]).optional(),
  status: z.enum(["ACTIVE", "SUSPENDED", "FLAGGED"]).optional(),
});

export const categorySchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase alphanumeric with hyphens"),
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
  icon: z.string().trim().max(40).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
});

export const resolveReportSchema = z.object({
  status: z.enum(["INVESTIGATING", "RESOLVED", "DISMISSED"]),
  resolutionNotes: z.string().trim().max(1000).optional(),
});

export const createReportSchema = z.object({
  targetItemId: z.string().trim().optional(),
  targetUserId: z.string().trim().optional(),
  targetRecoveryId: z.string().trim().optional(),
  reason: z.enum([
    "SUSPICIOUS_LISTING",
    "SPAM",
    "HARASSMENT",
    "OWNERSHIP_DISPUTE",
    "FRAUD",
    "OTHER",
  ]),
  description: z.string().trim().min(10).max(2000),
});
