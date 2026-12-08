import { z } from "zod";

export const createRecoverySchema = z.object({
  matchId: z.string().trim().min(1, "Match ID is required"),
});

export const scheduleHandoverSchema = z.object({
  handoverLocation: z.string().trim().min(3).max(300),
  handoverAt: z.string().datetime(),
  handoverNotes: z.string().trim().max(1000).optional(),
});

export const disputeRecoverySchema = z.object({
  reason: z.enum(["OWNERSHIP_DISPUTE", "FRAUD", "HARASSMENT", "OTHER"]),
  description: z.string().trim().min(10).max(2000),
});

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, "Message cannot be empty").max(2000),
});
