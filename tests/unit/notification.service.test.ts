import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/lib/database/prisma";
import { emailProvider } from "@/server/integrations/email-provider";
import { createNotification } from "@/server/modules/notifications/notification.service";

vi.mock("@/lib/database/prisma", () => ({
  prisma: {
    user: { findUnique: vi.fn() },
    notification: { findUnique: vi.fn(), create: vi.fn() },
  },
}));

vi.mock("@/server/integrations/email-provider", () => ({
  emailProvider: { isConfigured: vi.fn(), send: vi.fn() },
}));

vi.mock("@/lib/logging/logger", () => ({
  logger: { warn: vi.fn() },
}));

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Notification email HTML safety", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.example");
    vi.mocked(prisma.user.findUnique).mockResolvedValue({
      email: "recipient@example.com",
      name: "<img src=x onerror=\"alert('name')\">",
      profile: { notifyInApp: false, notifyEmail: true },
    } as never);
    vi.mocked(prisma.notification.findUnique).mockResolvedValue(null);
    vi.mocked(emailProvider.isConfigured).mockReturnValue(true);
    vi.mocked(emailProvider.send).mockResolvedValue({
      sent: true,
      provider: "test",
    });
  });

  it("escapes untrusted text and links in generated HTML", async () => {
    await createNotification({
      userId: "recipient-1",
      type: "POTENTIAL_MATCH",
      title: "Potential match",
      message: '<script>alert("message")</script> & details',
      linkUrl: '/matches?query="<bad>"',
    });

    expect(emailProvider.send).toHaveBeenCalledWith(
      expect.objectContaining({
        html:
          "<p>Hi &lt;img src=x onerror=&quot;alert(&#39;name&#39;)&quot;&gt;,</p>" +
          "<p>&lt;script&gt;alert(&quot;message&quot;)&lt;/script&gt; &amp; details</p>" +
          '<p><a href="https://app.example/matches?query=&quot;&lt;bad&gt;&quot;">View details</a></p>',
      })
    );
  });
});
