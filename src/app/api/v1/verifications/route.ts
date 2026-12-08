import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { createVerificationSchema } from "@/lib/validation/verification";
import { withApiHandler } from "@/server/middleware/api-handler";
import { initiateVerificationWorkflow } from "@/server/modules/verification/verification.service";

export const GET = withApiHandler(
  async (_req, ctx) => {
    const where =
      ctx.user!.role === "ADMIN"
        ? {}
        : {
            OR: [
              { claimantId: ctx.user!.id },
              { finderId: ctx.user!.id },
            ],
          };

    const verifications = await prisma.verificationRequest.findMany({
      where,
      include: {
        match: {
          select: {
            id: true,
            confidenceScore: true,
            categoryTier: true,
            lostItem: { select: { id: true, title: true } },
            foundItem: { select: { id: true, title: true } },
          },
        },
        questions: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            questionText: true,
            category: true,
            orderIndex: true,
            // Never expose expectedHintPrivate to claimant!
          },
        },
        answers: {
          select: {
            id: true,
            questionId: true,
            responderId: true,
            answerText: true,
            aiAssessmentScore: true,
            aiAssessmentNotes: true,
            createdAt: true,
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    return NextResponse.json({ verifications });
  },
  { requireAuth: true }
);

export const POST = withApiHandler(
  async (req, ctx) => {
    const body = await req.json();
    const { matchId } = createVerificationSchema.parse(body);
    const verification = await initiateVerificationWorkflow(
      matchId,
      ctx.user!.id,
      ctx.correlationId
    );
    return NextResponse.json({ verification }, { status: 201 });
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "verification-init", limit: 15, windowMs: 60_000 },
  }
);
