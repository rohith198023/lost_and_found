import { prisma } from "@/lib/database/prisma";
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utilities/errors";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createNotification } from "@/server/modules/notifications/notification.service";

export async function initiateVerificationWorkflow(
  matchId: string,
  actorId: string,
  correlationId: string
) {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    include: {
      lostItem: { include: { category: true, owner: true } },
      foundItem: { include: { category: true, owner: true } },
      verificationRequests: true,
      recovery: true,
    },
  });

  if (!match) {
    throw new NotFoundError("Match not found.");
  }

  const isParticipant =
    match.lostItem.ownerId === actorId || match.foundItem.ownerId === actorId;
  if (!isParticipant) {
    throw new ForbiddenError(
      "Only the lost item owner or finder can initiate verification."
    );
  }

  if (
    match.lostItem.status === "RECOVERED" ||
    match.foundItem.status === "RECOVERED"
  ) {
    throw new ConflictError("One of these items has already been recovered.");
  }

  const existingActive = match.verificationRequests.find(
    (v) => v.status !== "REJECTED"
  );
  if (existingActive) {
    return prisma.verificationRequest.findUniqueOrThrow({
      where: { id: existingActive.id },
      include: {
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
        answers: true,
      },
    });
  }

  // Generate verification questions using Gemini (or structured deterministic fallback if unconfigured)
  let generatedQuestions = await geminiProvider.generateVerificationQuestions({
    itemTitle: match.foundItem.title,
    categoryName: match.foundItem.category.name,
    publicDescription: match.foundItem.description,
    privateDetails: match.foundItem.privateDetails,
    distinguishingFeatures: match.foundItem.distinguishingFeatures,
    brand: match.foundItem.brand,
    model: match.foundItem.model,
    color: match.foundItem.color,
  });

  if (!generatedQuestions || generatedQuestions.length === 0) {
    generatedQuestions = [
      {
        questionText: `What specific unique marks, scratches, stickers, or contents are on or inside this ${match.foundItem.category.name.toLowerCase()} that were not listed publicly?`,
        category: "distinguishing_mark",
        expectedHintPrivate: match.foundItem.privateDetails ?? "",
      },
      {
        questionText:
          "Can you confirm the exact brand, model, or serial/identifying detail?",
        category: "brand_model",
        expectedHintPrivate: `${match.foundItem.brand ?? ""} ${match.foundItem.model ?? ""}`.trim(),
      },
      {
        questionText:
          "Where specifically did you last have the item and what approximate time did you notice it missing?",
        category: "circumstance",
        expectedHintPrivate: match.lostItem.locationDescription,
      },
    ];
  }

  const verification = await prisma.$transaction(async (tx) => {
    const req = await tx.verificationRequest.create({
      data: {
        matchId: match.id,
        claimantId: match.lostItem.ownerId,
        finderId: match.foundItem.ownerId,
        status: "AWAITING_ANSWERS",
        questions: {
          create: generatedQuestions.map((q, idx) => ({
            questionText: q.questionText,
            category: q.category,
            expectedHintPrivate: q.expectedHintPrivate,
            orderIndex: idx,
          })),
        },
      },
      include: {
        questions: {
          orderBy: { orderIndex: "asc" },
          select: {
            id: true,
            questionText: true,
            category: true,
            orderIndex: true,
          },
        },
        answers: true,
      },
    });

    await tx.match.update({
      where: { id: match.id },
      data: { status: "VERIFICATION_PENDING" },
    });

    if (!match.recovery) {
      await tx.recovery.create({
        data: {
          matchId: match.id,
          lostItemId: match.lostItemId,
          foundItemId: match.foundItemId,
          claimantId: match.lostItem.ownerId,
          finderId: match.foundItem.ownerId,
          status: "VERIFICATION_PENDING",
        },
      });
    }

    return req;
  });

  await recordAuditLog({
    actorId,
    actorType: "AI_AGENT",
    action: "VERIFICATION_QUESTIONS_GENERATED",
    entityType: "VerificationRequest",
    entityId: verification.id,
    correlationId,
    metadata: {
      matchId,
      questionCount: generatedQuestions.length,
      usedGemini: geminiProvider.isConfigured(),
    },
  });

  await createNotification({
    userId: match.lostItem.ownerId,
    type: "VERIFICATION_REQUESTED",
    title: "Ownership verification questions ready",
    message: `Please answer ${generatedQuestions.length} verification questions to confirm ownership of "${match.foundItem.title}".`,
    linkUrl: `/verifications?id=${verification.id}`,
    dedupeKey: `verify-req:${verification.id}`,
  });

  return verification;
}

export async function submitVerificationAnswers(
  verificationRequestId: string,
  responderId: string,
  answers: Array<{ questionId: string; answerText: string }>,
  correlationId: string
) {
  const vr = await prisma.verificationRequest.findUnique({
    where: { id: verificationRequestId },
    include: {
      questions: true,
      match: {
        include: {
          foundItem: true,
          lostItem: true,
          recovery: true,
        },
      },
    },
  });

  if (!vr) {
    throw new NotFoundError("Verification request not found.");
  }

  if (vr.claimantId !== responderId) {
    throw new ForbiddenError(
      "Only the claimant (lost item owner) may submit ownership verification answers."
    );
  }

  if (vr.status !== "AWAITING_ANSWERS" && vr.status !== "PENDING_QUESTIONS") {
    throw new ConflictError(
      "Verification answers have already been submitted for this request."
    );
  }

  const validQuestionIds = new Set(vr.questions.map((q) => q.id));
  for (const ans of answers) {
    if (!validQuestionIds.has(ans.questionId)) {
      throw new BadRequestError("Answer references an invalid question ID.");
    }
  }

  // Persist answers first
  await prisma.$transaction(async (tx) => {
    for (const ans of answers) {
      await tx.verificationAnswer.upsert({
        where: {
          questionId_responderId: {
            questionId: ans.questionId,
            responderId,
          },
        },
        update: { answerText: ans.answerText },
        create: {
          questionId: ans.questionId,
          verificationRequestId: vr.id,
          responderId,
          answerText: ans.answerText,
        },
      });
    }

    await tx.verificationRequest.update({
      where: { id: vr.id },
      data: { status: "SUBMITTED" },
    });

    await tx.match.update({
      where: { id: vr.matchId },
      data: { status: "VERIFICATION_IN_PROGRESS" },
    });

    if (vr.match.recovery) {
      await tx.recovery.update({
        where: { id: vr.match.recovery.id },
        data: { status: "VERIFICATION_IN_PROGRESS" },
      });
    }
  });

  // Evaluate with Gemini (never auto-approves ownership; uncertain cases escalate to human/admin)
  const qaPairs = vr.questions.map((q) => {
    const matchedAns = answers.find((a) => a.questionId === q.id);
    return {
      questionId: q.id,
      questionText: q.questionText,
      expectedHintPrivate: q.expectedHintPrivate,
      answerText: matchedAns?.answerText ?? "",
    };
  });

  const assessment = await geminiProvider.assessVerificationAnswers({
    itemTitle: vr.match.foundItem.title,
    privateDetails: vr.match.foundItem.privateDetails,
    distinguishingFeatures: vr.match.foundItem.distinguishingFeatures,
    brand: vr.match.foundItem.brand,
    model: vr.match.foundItem.model,
    color: vr.match.foundItem.color,
    qaPairs,
  });

  let nextStatus:
    | "AI_RECOMMENDED_PASS"
    | "AI_RECOMMENDED_FAIL"
    | "ESCALATED" = "ESCALATED";
  let aiRecommendation = "NEEDS_HUMAN_REVIEW";
  let aiReasoning =
    "Gemini AI is not configured or returned an uncertain assessment; escalated for finder/administrator manual review.";
  let aiConfidence = 0.5;

  if (assessment) {
    aiRecommendation = assessment.recommendation;
    aiReasoning = assessment.reasoning;
    aiConfidence = assessment.confidence;

    if (
      assessment.recommendation === "LIKELY_OWNER" &&
      assessment.confidence >= 0.75
    ) {
      nextStatus = "AI_RECOMMENDED_PASS";
    } else if (
      assessment.recommendation === "UNLIKELY_OWNER" &&
      assessment.confidence >= 0.75
    ) {
      nextStatus = "AI_RECOMMENDED_FAIL";
    } else {
      nextStatus = "ESCALATED";
    }

    for (const qScore of assessment.perQuestionScores) {
      await prisma.verificationAnswer.updateMany({
        where: {
          questionId: qScore.questionId,
          responderId,
        },
        data: {
          aiAssessmentScore: qScore.score,
          aiAssessmentNotes: qScore.notes,
        },
      });
    }
  }

  const updated = await prisma.verificationRequest.update({
    where: { id: vr.id },
    data: {
      status: nextStatus,
      aiRecommendation,
      aiReasoning,
      aiConfidence,
    },
    include: {
      questions: {
        orderBy: { orderIndex: "asc" },
        select: {
          id: true,
          questionText: true,
          category: true,
          orderIndex: true,
        },
      },
      answers: true,
    },
  });

  await recordAuditLog({
    actorId: responderId,
    actorType: "AI_AGENT",
    action: "VERIFICATION_ASSESSED",
    entityType: "VerificationRequest",
    entityId: vr.id,
    correlationId,
    metadata: {
      nextStatus,
      aiRecommendation,
      aiConfidence,
    },
  });

  await createNotification({
    userId: vr.finderId,
    type: "VERIFICATION_SUBMITTED",
    title: "Claimant submitted verification answers",
    message: `The claimant answered verification questions for "${vr.match.foundItem.title}". Please review and confirm.`,
    linkUrl: `/verifications?id=${vr.id}`,
    dedupeKey: `verify-sub:${vr.id}`,
  });

  return updated;
}

export async function reviewVerificationRequest(
  verificationRequestId: string,
  reviewerId: string,
  reviewerRole: string,
  decision: "APPROVED" | "REJECTED" | "ESCALATED",
  reviewNotes: string | undefined,
  correlationId: string
) {
  const vr = await prisma.verificationRequest.findUnique({
    where: { id: verificationRequestId },
    include: { match: { include: { recovery: true, foundItem: true } } },
  });

  if (!vr) {
    throw new NotFoundError("Verification request not found.");
  }

  const isAdmin = reviewerRole === "ADMIN";
  const isFinder = vr.finderId === reviewerId;
  if (!isAdmin && !isFinder) {
    throw new ForbiddenError(
      "Only the finder or an administrator can review this verification."
    );
  }

  const result = await prisma.$transaction(async (tx) => {
    const updatedVr = await tx.verificationRequest.update({
      where: { id: vr.id },
      data: {
        status: decision,
        reviewedById: reviewerId,
        reviewNotes: reviewNotes ?? null,
      },
    });

    if (decision === "APPROVED") {
      await tx.match.update({
        where: { id: vr.matchId },
        data: { status: "CONFIRMED" },
      });

      const recovery = vr.match.recovery
        ? await tx.recovery.update({
            where: { id: vr.match.recovery.id },
            data: { status: "OWNERSHIP_CONFIRMED" },
          })
        : await tx.recovery.create({
            data: {
              matchId: vr.matchId,
              lostItemId: vr.match.lostItemId,
              foundItemId: vr.match.foundItemId,
              claimantId: vr.claimantId,
              finderId: vr.finderId,
              status: "OWNERSHIP_CONFIRMED",
            },
          });

      // Ensure secure conversation exists for recovery coordination
      await tx.conversation.upsert({
        where: { recoveryId: recovery.id },
        update: {},
        create: { recoveryId: recovery.id },
      });
    } else if (decision === "REJECTED") {
      await tx.match.update({
        where: { id: vr.matchId },
        data: { status: "DISMISSED" },
      });
      if (vr.match.recovery) {
        await tx.recovery.update({
          where: { id: vr.match.recovery.id },
          data: { status: "CANCELLED" },
        });
      }
    }

    return updatedVr;
  });

  await recordAuditLog({
    actorId: reviewerId,
    actorType: isAdmin ? "ADMIN" : "USER",
    action: `VERIFICATION_${decision}`,
    entityType: "VerificationRequest",
    entityId: vr.id,
    correlationId,
    metadata: { reviewNotes },
  });

  await createNotification({
    userId: vr.claimantId,
    type: "VERIFICATION_DECISION",
    title:
      decision === "APPROVED"
        ? "Ownership confirmed!"
        : decision === "REJECTED"
          ? "Verification declined"
          : "Verification escalated for review",
    message:
      decision === "APPROVED"
        ? `Ownership of "${vr.match.foundItem.title}" has been confirmed. You can now coordinate handover.`
        : decision === "REJECTED"
          ? `Your verification for "${vr.match.foundItem.title}" was declined.`
          : `Your verification for "${vr.match.foundItem.title}" was escalated to an administrator.`,
    linkUrl: `/recoveries`,
  });

  return result;
}
