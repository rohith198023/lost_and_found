import { beforeEach, describe, expect, it, vi } from "vitest";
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
import {
  initiateVerificationWorkflow,
  reviewVerificationRequest,
  submitVerificationAnswers,
} from "@/server/modules/verification/verification.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    match: { findUnique: vi.fn(), update: vi.fn() },
    verificationRequest: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    verificationAnswer: { upsert: vi.fn(), updateMany: vi.fn() },
    recovery: { create: vi.fn(), update: vi.fn() },
    conversation: { upsert: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/server/integrations/gemini-provider", () => ({
  geminiProvider: {
    isConfigured: vi.fn(),
    generateVerificationQuestions: vi.fn(),
    assessVerificationAnswers: vi.fn(),
  },
}));

vi.mock("@/server/modules/audit/audit.service", () => ({
  recordAuditLog: vi.fn(),
}));

vi.mock("@/server/modules/notifications/notification.service", () => ({
  createNotification: vi.fn(),
}));

const baseMatch = {
  id: "match-1",
  lostItemId: "lost-1",
  foundItemId: "found-1",
  lostItem: {
    id: "lost-1",
    ownerId: "claimant-1",
    status: "OPEN",
    locationDescription: "Library 2nd floor",
    category: { name: "Electronics" },
    owner: { id: "claimant-1" },
  },
  foundItem: {
    id: "found-1",
    ownerId: "finder-1",
    title: "Black Sony Headphones",
    status: "OPEN",
    description: "Found near study desk",
    privateDetails: "Initials AR inside case",
    distinguishingFeatures: "Scuff on left cup",
    brand: "Sony",
    model: "WH-1000XM5",
    color: "Black",
    category: { name: "Electronics" },
    owner: { id: "finder-1" },
  },
  verificationRequests: [],
  recovery: null,
};

describe("verification.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(geminiProvider.isConfigured).mockReturnValue(false);
    vi.mocked(geminiProvider.generateVerificationQuestions).mockResolvedValue(null);
    vi.mocked(geminiProvider.assessVerificationAnswers).mockResolvedValue(null);
  });

  describe("initiateVerificationWorkflow", () => {
    it("throws NotFoundError when match does not exist", async () => {
      vi.mocked(prisma.match.findUnique).mockResolvedValue(null);
      await expect(
        initiateVerificationWorkflow("missing", "claimant-1", "corr-1")
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("forbids non-participants from initiating verification", async () => {
      vi.mocked(prisma.match.findUnique).mockResolvedValue(baseMatch as never);
      await expect(
        initiateVerificationWorkflow("match-1", "outsider-1", "corr-1")
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects verification if either item is already RECOVERED", async () => {
      vi.mocked(prisma.match.findUnique).mockResolvedValue({
        ...baseMatch,
        foundItem: { ...baseMatch.foundItem, status: "RECOVERED" },
      } as never);
      await expect(
        initiateVerificationWorkflow("match-1", "claimant-1", "corr-1")
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("omits expectedHintPrivate when returning an existing active verification", async () => {
      vi.mocked(prisma.match.findUnique).mockResolvedValue({
        ...baseMatch,
        verificationRequests: [{ id: "vr-existing", status: "AWAITING_ANSWERS" }],
      } as never);
      vi.mocked(prisma.verificationRequest.findUniqueOrThrow).mockResolvedValue({
        id: "vr-existing",
        questions: [
          {
            id: "q-1",
            questionText: "What is inside?",
            category: "distinguishing_mark",
            orderIndex: 0,
          },
        ],
        answers: [],
      } as never);

      const res = await initiateVerificationWorkflow(
        "match-1",
        "claimant-1",
        "corr-1"
      );

      expect(res.id).toBe("vr-existing");
      expect(prisma.verificationRequest.findUniqueOrThrow).toHaveBeenCalledWith({
        where: { id: "vr-existing" },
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
    });

    it("creates deterministic fallback questions, recovery, audit log, and notification", async () => {
      vi.mocked(prisma.match.findUnique).mockResolvedValue(baseMatch as never);
      const createdVr = {
        id: "vr-new",
        questions: [{ id: "q-1", questionText: "Q1", category: "c", orderIndex: 0 }],
        answers: [],
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) => {
        const tx = {
          verificationRequest: { create: vi.fn().mockResolvedValue(createdVr) },
          match: { update: vi.fn() },
          recovery: { create: vi.fn() },
        };
        return cb(tx as never);
      });

      const res = await initiateVerificationWorkflow(
        "match-1",
        "claimant-1",
        "corr-1"
      );

      expect(res.id).toBe("vr-new");
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "VERIFICATION_QUESTIONS_GENERATED",
          entityId: "vr-new",
        })
      );
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "claimant-1",
          type: "VERIFICATION_REQUESTED",
        })
      );
    });
  });

  describe("submitVerificationAnswers", () => {
    const activeVr = {
      id: "vr-1",
      matchId: "match-1",
      claimantId: "claimant-1",
      finderId: "finder-1",
      status: "AWAITING_ANSWERS",
      questions: [
        {
          id: "q-1",
          questionText: "What initials are inside?",
          expectedHintPrivate: "AR",
        },
      ],
      match: {
        foundItem: baseMatch.foundItem,
        lostItem: baseMatch.lostItem,
        recovery: { id: "rec-1" },
      },
    };

    it("rejects submission from non-claimant (e.g. finder or outsider)", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        activeVr as never
      );
      await expect(
        submitVerificationAnswers(
          "vr-1",
          "finder-1",
          [{ questionId: "q-1", answerText: "AR" }],
          "corr-1"
        )
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects invalid question IDs", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        activeVr as never
      );
      await expect(
        submitVerificationAnswers(
          "vr-1",
          "claimant-1",
          [{ questionId: "unknown-q", answerText: "AR" }],
          "corr-1"
        )
      ).rejects.toBeInstanceOf(BadRequestError);
    });

    it("escalates to human review when AI is unconfigured and never auto-approves", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        activeVr as never
      );
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) => {
        const tx = {
          verificationAnswer: { upsert: vi.fn() },
          verificationRequest: { update: vi.fn() },
          match: { update: vi.fn() },
          recovery: { update: vi.fn() },
        };
        return cb(tx as never);
      });
      vi.mocked(prisma.verificationRequest.update).mockResolvedValue({
        id: "vr-1",
        status: "ESCALATED",
      } as never);

      const res = await submitVerificationAnswers(
        "vr-1",
        "claimant-1",
        [{ questionId: "q-1", answerText: "Initials AR" }],
        "corr-1"
      );

      expect(res.status).toBe("ESCALATED");
      expect(prisma.verificationRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "ESCALATED" }),
        })
      );
    });

    it("sets AI_RECOMMENDED_PASS (not APPROVED) when Gemini confidence >= 0.75", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        activeVr as never
      );
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) => {
        const tx = {
          verificationAnswer: { upsert: vi.fn() },
          verificationRequest: { update: vi.fn() },
          match: { update: vi.fn() },
          recovery: { update: vi.fn() },
        };
        return cb(tx as never);
      });
      vi.mocked(geminiProvider.assessVerificationAnswers).mockResolvedValue({
        recommendation: "LIKELY_OWNER",
        confidence: 0.92,
        reasoning: "Matches private details",
        perQuestionScores: [{ questionId: "q-1", score: 0.95, notes: "Exact match" }],
      });
      vi.mocked(prisma.verificationRequest.update).mockResolvedValue({
        id: "vr-1",
        status: "AI_RECOMMENDED_PASS",
      } as never);

      await submitVerificationAnswers(
        "vr-1",
        "claimant-1",
        [{ questionId: "q-1", answerText: "Initials AR" }],
        "corr-1"
      );

      expect(prisma.verificationRequest.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ status: "AI_RECOMMENDED_PASS" }),
        })
      );
    });
  });

  describe("reviewVerificationRequest", () => {
    const submittedVr = {
      id: "vr-1",
      matchId: "match-1",
      claimantId: "claimant-1",
      finderId: "finder-1",
      match: {
        lostItemId: "lost-1",
        foundItemId: "found-1",
        recovery: { id: "rec-1" },
        foundItem: { title: "Sony Headphones" },
      },
    };

    it("forbids claimant from self-approving verification", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        submittedVr as never
      );
      await expect(
        reviewVerificationRequest(
          "vr-1",
          "claimant-1",
          "USER",
          "APPROVED",
          undefined,
          "corr-1"
        )
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("allows finder to approve and ensures recovery + conversation exist", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        submittedVr as never
      );
      const txMock = {
        verificationRequest: {
          update: vi.fn().mockResolvedValue({ id: "vr-1", status: "APPROVED" }),
        },
        match: { update: vi.fn() },
        recovery: { update: vi.fn().mockResolvedValue({ id: "rec-1" }) },
        conversation: { upsert: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      const res = await reviewVerificationRequest(
        "vr-1",
        "finder-1",
        "USER",
        "APPROVED",
        "Verified",
        "corr-1"
      );

      expect(res.status).toBe("APPROVED");
      expect(txMock.recovery.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { status: "OWNERSHIP_CONFIRMED" },
        })
      );
      expect(txMock.conversation.upsert).toHaveBeenCalled();
    });

    it("dismisses match and cancels recovery when rejected", async () => {
      vi.mocked(prisma.verificationRequest.findUnique).mockResolvedValue(
        submittedVr as never
      );
      const txMock = {
        verificationRequest: {
          update: vi.fn().mockResolvedValue({ id: "vr-1", status: "REJECTED" }),
        },
        match: { update: vi.fn() },
        recovery: { update: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      await reviewVerificationRequest(
        "vr-1",
        "admin-1",
        "ADMIN",
        "REJECTED",
        "Incorrect answer",
        "corr-1"
      );

      expect(txMock.match.update).toHaveBeenCalledWith({
        where: { id: "match-1" },
        data: { status: "DISMISSED" },
      });
      expect(txMock.recovery.update).toHaveBeenCalledWith({
        where: { id: "rec-1" },
        data: { status: "CANCELLED" },
      });
    });
  });
});
