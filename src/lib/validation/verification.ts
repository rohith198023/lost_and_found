import { z } from "zod";

export const createVerificationSchema = z.object({
  matchId: z.string().trim().min(1, "Match ID is required"),
});

export const submitVerificationAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().trim().min(1),
        answerText: z.string().trim().min(1, "Answer cannot be empty").max(1500),
      })
    )
    .min(1, "At least one answer is required"),
});

export const verificationReviewSchema = z.object({
  decision: z.enum(["APPROVED", "REJECTED", "ESCALATED"]),
  reviewNotes: z.string().trim().max(1000).optional(),
});
