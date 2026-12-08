import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utilities/errors";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import { createNotification } from "@/server/modules/notifications/notification.service";
import {
  confirmHandover,
  disputeRecovery,
  scheduleHandover,
} from "@/server/modules/recovery/recovery.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    recovery: { findUnique: vi.fn(), update: vi.fn() },
    user: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/server/modules/audit/audit.service", () => ({
  recordAuditLog: vi.fn(),
}));

vi.mock("@/server/modules/notifications/notification.service", () => ({
  createNotification: vi.fn(),
}));

const baseRecovery = {
  id: "rec-1",
  matchId: "match-1",
  lostItemId: "lost-1",
  foundItemId: "found-1",
  claimantId: "claimant-1",
  finderId: "finder-1",
  status: "OWNERSHIP_CONFIRMED",
  claimantConfirmedAt: null as Date | null,
  finderConfirmedAt: null as Date | null,
  foundItem: { title: "Sony Headphones" },
  conversation: { id: "conv-1" },
};

describe("recovery.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("scheduleHandover", () => {
    it("throws NotFoundError when recovery is missing", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue(null);
      await expect(
        scheduleHandover(
          "missing",
          "claimant-1",
          {
            handoverLocation: "Library",
            handoverAt: "2026-12-10T10:00:00.000Z",
          },
          "corr-1"
        )
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it("forbids non-participants from scheduling handover", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue(
        baseRecovery as never
      );
      await expect(
        scheduleHandover(
          "rec-1",
          "outsider-1",
          {
            handoverLocation: "Library",
            handoverAt: "2026-12-10T10:00:00.000Z",
          },
          "corr-1"
        )
      ).rejects.toBeInstanceOf(ForbiddenError);
    });

    it("rejects scheduling on completed or cancelled recovery", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue({
        ...baseRecovery,
        status: "RECOVERY_COMPLETED",
      } as never);
      await expect(
        scheduleHandover(
          "rec-1",
          "claimant-1",
          {
            handoverLocation: "Library",
            handoverAt: "2026-12-10T10:00:00.000Z",
          },
          "corr-1"
        )
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("schedules handover, posts system message, logs audit, and notifies other party", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue(
        baseRecovery as never
      );
      const txMock = {
        recovery: {
          update: vi
            .fn()
            .mockResolvedValue({ ...baseRecovery, status: "HANDOVER_SCHEDULED" }),
        },
        conversation: { create: vi.fn() },
        message: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      const res = await scheduleHandover(
        "rec-1",
        "claimant-1",
        {
          handoverLocation: "Central Desk",
          handoverAt: "2026-12-10T10:00:00.000Z",
        },
        "corr-1"
      );

      expect(res.status).toBe("HANDOVER_SCHEDULED");
      expect(txMock.message.create).toHaveBeenCalled();
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "finder-1",
          type: "HANDOVER_SCHEDULED",
        })
      );
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: "HANDOVER_SCHEDULED" })
      );
    });
  });

  describe("confirmHandover", () => {
    it("rejects confirmation before ownership is confirmed (prevents workflow bypass)", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue({
        ...baseRecovery,
        status: "VERIFICATION_PENDING",
      } as never);
      await expect(
        confirmHandover("rec-1", "claimant-1", "corr-1")
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("rejects duplicate confirmation once already RECOVERY_COMPLETED", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue({
        ...baseRecovery,
        status: "RECOVERY_COMPLETED",
      } as never);
      await expect(
        confirmHandover("rec-1", "claimant-1", "corr-1")
      ).rejects.toBeInstanceOf(ConflictError);
    });

    it("records partial confirmation when only one party has confirmed", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue({
        ...baseRecovery,
        status: "HANDOVER_SCHEDULED",
      } as never);
      const txMock = {
        recovery: {
          update: vi.fn().mockResolvedValue({
            ...baseRecovery,
            status: "HANDOVER_SCHEDULED",
            claimantConfirmedAt: new Date(),
          }),
        },
        match: { update: vi.fn() },
        item: { updateMany: vi.fn() },
        message: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      const res = await confirmHandover("rec-1", "claimant-1", "corr-1");
      expect(res.status).toBe("HANDOVER_SCHEDULED");
      expect(txMock.match.update).not.toHaveBeenCalled();
      expect(txMock.item.updateMany).not.toHaveBeenCalled();
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: "HANDOVER_PARTY_CONFIRMED" })
      );
    });

    it("completes recovery and marks match and items RECOVERED when both parties confirm", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue({
        ...baseRecovery,
        status: "HANDOVER_SCHEDULED",
        claimantConfirmedAt: new Date(),
      } as never);
      const txMock = {
        recovery: {
          update: vi.fn().mockResolvedValue({
            ...baseRecovery,
            status: "RECOVERY_COMPLETED",
          }),
        },
        match: { update: vi.fn() },
        item: { updateMany: vi.fn() },
        message: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      const res = await confirmHandover("rec-1", "finder-1", "corr-1");
      expect(res.status).toBe("RECOVERY_COMPLETED");
      expect(txMock.match.update).toHaveBeenCalledWith({
        where: { id: "match-1" },
        data: { status: "RECOVERED" },
      });
      expect(txMock.item.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ["lost-1", "found-1"] } },
        data: { status: "RECOVERED" },
      });
      expect(recordAuditLog).toHaveBeenCalledWith(
        expect.objectContaining({ action: "RECOVERY_COMPLETED" })
      );
    });
  });

  describe("disputeRecovery", () => {
    it("marks recovery and match DISPUTED, creates report, and notifies active admins", async () => {
      vi.mocked(prisma.recovery.findUnique).mockResolvedValue(
        baseRecovery as never
      );
      vi.mocked(prisma.user.findMany).mockResolvedValue([
        { id: "admin-1" },
      ] as never);
      const txMock = {
        recovery: {
          update: vi
            .fn()
            .mockResolvedValue({ ...baseRecovery, status: "DISPUTED" }),
        },
        match: { update: vi.fn() },
        report: { create: vi.fn() },
      };
      vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
        cb(txMock as never)
      );

      const res = await disputeRecovery(
        "rec-1",
        "claimant-1",
        { reason: "OWNERSHIP_DISPUTE", description: "Serial mismatch" },
        "corr-1"
      );

      expect(res.status).toBe("DISPUTED");
      expect(txMock.report.create).toHaveBeenCalled();
      expect(createNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: "admin-1",
          type: "DISPUTE_CREATED",
        })
      );
    });
  });
});
