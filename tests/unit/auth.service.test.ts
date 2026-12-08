import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { hashPassword, verifyPassword } from "@/lib/security/password";
import {
  BadRequestError,
  ConflictError,
  UnauthorizedError,
} from "@/lib/utilities/errors";
import { emailProvider } from "@/server/integrations/email-provider";
import { recordAuditLog } from "@/server/modules/audit/audit.service";
import {
  loginUser,
  logoutSession,
  registerUser,
  requestPasswordReset,
  resetPasswordWithToken,
  verifyEmailToken,
} from "@/server/modules/auth/auth.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    session: { create: vi.fn(), deleteMany: vi.fn() },
    verificationToken: {
      findUnique: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

vi.mock("@/lib/security/password", () => ({
  hashPassword: vi.fn(),
  verifyPassword: vi.fn(),
}));

vi.mock("@/server/integrations/email-provider", () => ({
  emailProvider: { isConfigured: vi.fn(), send: vi.fn() },
}));

vi.mock("@/server/modules/audit/audit.service", () => ({
  recordAuditLog: vi.fn(),
}));

const meta = {
  ipAddress: "127.0.0.1",
  userAgent: "vitest",
  correlationId: "corr-1",
};

describe("auth.service", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hashPassword).mockResolvedValue("hashed-pw");
    vi.mocked(verifyPassword).mockResolvedValue(true);
    vi.mocked(emailProvider.isConfigured).mockReturnValue(false);
    vi.mocked(emailProvider.send).mockResolvedValue({
      sent: true,
      provider: "mock",
    });
  });

  it("rejects duplicate email registration with ConflictError", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({ id: "u-1" } as never);
    await expect(
      registerUser(
        { name: "Alice", email: "alice@example.com", password: "Password123!" },
        meta
      )
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("registers user, creates hashed session, sends email, and logs audit", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    const createdUser = {
      id: "u-new",
      email: "alice@example.com",
      name: "Alice",
      role: "USER",
      emailVerified: null,
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) => {
      const tx = {
        user: { create: vi.fn().mockResolvedValue(createdUser) },
        verificationToken: { create: vi.fn() },
      };
      return cb(tx as never);
    });

    const result = await registerUser(
      { name: "Alice", email: "alice@example.com", password: "Password123!" },
      meta
    );

    expect(result.user.id).toBe("u-new");
    expect(result.rawToken).toBeTruthy();
    expect(prisma.session.create).toHaveBeenCalledTimes(1);
    expect(emailProvider.send).toHaveBeenCalledTimes(1);
    expect(recordAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({ action: "USER_REGISTERED" })
    );
  });

  it("rejects suspended accounts and invalid passwords on login", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "u-1",
      email: "a@example.com",
      name: "Alice",
      role: "USER",
      status: "SUSPENDED",
      passwordHash: "hash",
      emailVerified: null,
      deletedAt: null,
    } as never);

    await expect(
      loginUser({ email: "a@example.com", password: "Password123!" }, meta)
    ).rejects.toBeInstanceOf(UnauthorizedError);

    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "u-1",
      email: "a@example.com",
      name: "Alice",
      role: "USER",
      status: "ACTIVE",
      passwordHash: "hash",
      emailVerified: null,
      deletedAt: null,
    } as never);
    vi.mocked(verifyPassword).mockResolvedValue(false);

    await expect(
      loginUser({ email: "a@example.com", password: "wrong" }, meta)
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  it("logs in active user with valid password", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      id: "u-1",
      email: "a@example.com",
      name: "Alice",
      role: "USER",
      status: "ACTIVE",
      passwordHash: "hash",
      emailVerified: null,
      deletedAt: null,
    } as never);

    const res = await loginUser(
      { email: "a@example.com", password: "Password123!" },
      meta
    );
    expect(res.user.id).toBe("u-1");
    expect(prisma.session.create).toHaveBeenCalledTimes(1);
  });

  it("deletes session on logout", async () => {
    await logoutSession("sess-1", "u-1", {
      ipAddress: "127.0.0.1",
      correlationId: "corr-1",
    });
    expect(prisma.session.deleteMany).toHaveBeenCalledWith({
      where: { id: "sess-1" },
    });
  });

  it("rejects expired or wrong-type email verification tokens", async () => {
    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      id: "vt-1",
      identifier: "a@example.com",
      type: "EMAIL_VERIFICATION",
      expires: new Date(Date.now() - 1000),
    } as never);

    await expect(verifyEmailToken("raw-token", "corr-1")).rejects.toBeInstanceOf(
      BadRequestError
    );
  });

  it("prevents email enumeration on password reset for unknown accounts", async () => {
    vi.mocked(prisma.user.findUnique).mockResolvedValue(null);
    const res = await requestPasswordReset("unknown@example.com", "corr-1");
    expect(res).toEqual({});
    expect(prisma.verificationToken.create).not.toHaveBeenCalled();
  });

  it("invalidates all existing user sessions on password reset", async () => {
    vi.mocked(prisma.verificationToken.findUnique).mockResolvedValue({
      id: "vt-1",
      identifier: "a@example.com",
      type: "PASSWORD_RESET",
      expires: new Date(Date.now() + 60_000),
    } as never);

    const txMock = {
      user: { update: vi.fn().mockResolvedValue({ id: "u-1" }) },
      session: { deleteMany: vi.fn() },
      verificationToken: { delete: vi.fn() },
    };
    vi.mocked(prisma.$transaction).mockImplementation(async (cb) =>
      cb(txMock as never)
    );

    await resetPasswordWithToken("raw-token", "NewPassword123!", "corr-1");
    expect(txMock.session.deleteMany).toHaveBeenCalledWith({
      where: { userId: "u-1" },
    });
    expect(txMock.verificationToken.delete).toHaveBeenCalledWith({
      where: { id: "vt-1" },
    });
  });
});
