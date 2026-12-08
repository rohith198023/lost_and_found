import { afterAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/database/prisma";

const BASE_URL = process.env.INTEGRATION_BASE_URL || "http://127.0.0.1:3000";
const RUN_LIVE = process.env.RUN_LIVE_INTEGRATION === "true";

function extractCookie(res: Response): string {
  const setCookie = res.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/lf_session=([^;]+)/);
  return match ? `lf_session=${match[1]}` : "";
}

describe.skipIf(!RUN_LIVE)(
  "Full Lost-to-Found Recovery Lifecycle & Security Integration",
  () => {
    const suffix = Date.now();
    const claimantEmail = `claimant_${suffix}@test.local`;
    const finderEmail = `finder_${suffix}@test.local`;
    const outsiderEmail = `outsider_${suffix}@test.local`;

    let claimantCookie = "";
    let finderCookie = "";
    let outsiderCookie = "";
    let categoryId = "";
    let lostItemId = "";
    let foundItemId = "";
    let matchId = "";
    let verificationId = "";
    let questionIds: string[] = [];
    let recoveryId = "";
    let conversationId = "";

    afterAll(async () => {
      // Clean up test records from Supabase
      const emails = [claimantEmail, finderEmail, outsiderEmail];
      await prisma.item.deleteMany({
        where: { owner: { email: { in: emails } } },
      });
      await prisma.user.deleteMany({
        where: { email: { in: emails } },
      });
      await prisma.$disconnect();
    }, 30_000);

    it("rejects unauthenticated access to protected endpoints", async () => {
      const endpoints = [
        "/api/v1/matches",
        "/api/v1/verifications",
        "/api/v1/recoveries",
        "/api/v1/notifications",
        "/api/v1/admin/overview",
      ];
      for (const path of endpoints) {
        const res = await fetch(`${BASE_URL}${path}`);
        expect(res.status).toBe(401);
      }
    });

    it("registers and verifies Claimant, Finder, and Outsider accounts", async () => {
      for (const [name, email, assign] of [
        ["Claimant User", claimantEmail, (c: string) => (claimantCookie = c)],
        ["Finder User", finderEmail, (c: string) => (finderCookie = c)],
        ["Outsider User", outsiderEmail, (c: string) => (outsiderCookie = c)],
      ] as const) {
        const res = await fetch(`${BASE_URL}/api/v1/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            email,
            password: "AuditPassword123!",
          }),
        });
        expect(res.status).toBe(201);
        const cookie = extractCookie(res);
        expect(cookie).toContain("lf_session=");
        assign(cookie);
      }

      // Non-admin must be rejected from /api/v1/admin/overview
      const adminRes = await fetch(`${BASE_URL}/api/v1/admin/overview`, {
        headers: { Cookie: claimantCookie },
      });
      expect(adminRes.status).toBe(403);
    }, 30_000);

    it("creates Lost and Found items and validates image uploads", async () => {
      const catRes = await fetch(`${BASE_URL}/api/v1/items/categories`);
      expect(catRes.status).toBe(200);
      const catJson = (await catRes.json()) as {
        categories: Array<{ id: string }>;
      };
      expect(catJson.categories.length).toBeGreaterThan(0);
      categoryId = catJson.categories[0].id;

      const lostPayload = {
        title: `Audit Test Sony WH-1000XM5 Headphones ${suffix}`,
        categoryId,
        description:
          "Lost black noise-cancelling headphones in hard carrying case at library.",
        privateDetails: "Sticker with initials AR inside carrying case",
        brand: "Sony",
        model: "WH-1000XM5",
        color: "Black",
        eventAt: new Date(Date.now() - 3600_000).toISOString(),
        locationDescription: "University Main Library 2nd Floor",
        latitude: 47.655,
        longitude: -122.308,
        contactPreference: "IN_APP",
      };
      const lostSubmissionKey = randomUUID();
      const lostRes = await fetch(`${BASE_URL}/api/v1/items/lost`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": lostSubmissionKey,
          Cookie: claimantCookie,
        },
        body: JSON.stringify(lostPayload),
      });
      expect(lostRes.status).toBe(201);
      lostItemId = ((await lostRes.json()) as { item: { id: string } }).item.id;

      const duplicateLostRes = await fetch(`${BASE_URL}/api/v1/items/lost`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": lostSubmissionKey,
          Cookie: claimantCookie,
        },
        body: JSON.stringify(lostPayload),
      });
      expect(duplicateLostRes.status).toBe(200);
      expect(
        ((await duplicateLostRes.json()) as { item: { id: string } }).item.id
      ).toBe(lostItemId);

      const foundRes = await fetch(`${BASE_URL}/api/v1/items/found`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": randomUUID(),
          Cookie: finderCookie,
        },
        body: JSON.stringify({
          title: `Found Sony WH-1000XM5 Black Headphones ${suffix}`,
          categoryId,
          description:
            "Found black Sony headphones inside hard zip case near library study desk.",
          privateDetails: "Has sticker with initials AR inside the case",
          brand: "Sony",
          model: "WH-1000XM5",
          color: "Black",
          eventAt: new Date().toISOString(),
          locationDescription: "University Main Library",
          latitude: 47.6552,
          longitude: -122.3082,
          storageInfo: "Library Front Desk",
          contactPreference: "IN_APP",
        }),
      });
      expect(foundRes.status).toBe(201);
      foundItemId = ((await foundRes.json()) as { item: { id: string } }).item
        .id;

      // Reject spoofed file upload
      const badForm = new FormData();
      badForm.append("itemId", foundItemId);
      badForm.append(
        "file",
        new Blob(["MZ_NOT_A_PNG"], { type: "image/png" }),
        "evil.png"
      );
      const badUpload = await fetch(`${BASE_URL}/api/v1/images`, {
        method: "POST",
        headers: { Cookie: finderCookie },
        body: badForm,
      });
      expect(badUpload.status).toBe(400);

      // Verify privateDetails are redacted for non-owners
      const publicViewRes = await fetch(
        `${BASE_URL}/api/v1/items/${foundItemId}`,
        { headers: { Cookie: outsiderCookie } }
      );
      const publicView = (await publicViewRes.json()) as {
        item: { privateDetails?: string };
      };
      expect(publicView.item.privateDetails).toBeUndefined();
    }, 30_000);

    it("runs AI matching, generates verification, enforces ownership, and completes dual-party recovery", async () => {
      // Run matching
      const runRes = await fetch(`${BASE_URL}/api/v1/matches/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: claimantCookie,
        },
        body: JSON.stringify({ itemId: lostItemId }),
      });
      expect(runRes.status).toBe(200);

      const matchesRes = await fetch(`${BASE_URL}/api/v1/matches`, {
        headers: { Cookie: claimantCookie },
      });
      const matchesJson = (await matchesRes.json()) as {
        data: Array<{
          id: string;
          lostItem: { id: string };
          foundItem: { id: string };
          confidenceScore: number;
        }>;
      };
      const targetMatch = matchesJson.data.find(
        (m) => m.lostItem.id === lostItemId && m.foundItem.id === foundItemId
      );
      expect(targetMatch).toBeDefined();
      expect(targetMatch!.confidenceScore).toBeGreaterThanOrEqual(65);
      matchId = targetMatch!.id;

      // Initiate verification
      const verRes = await fetch(`${BASE_URL}/api/v1/verifications`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: claimantCookie,
        },
        body: JSON.stringify({ matchId }),
      });
      expect(verRes.status).toBe(201);
      const verJson = (await verRes.json()) as {
        verification: {
          id: string;
          questions: Array<{ id: string; expectedHintPrivate?: string }>;
        };
      };
      verificationId = verJson.verification.id;
      questionIds = verJson.verification.questions.map((q) => q.id);
      expect(questionIds.length).toBeGreaterThan(0);

      // Claimant submits answers
      const ansRes = await fetch(
        `${BASE_URL}/api/v1/verifications/${verificationId}/answers`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: claimantCookie,
          },
          body: JSON.stringify({
            answers: questionIds.map((qid) => ({
              questionId: qid,
              answerText: "It has a sticker with my initials AR inside the case.",
            })),
          }),
        }
      );
      expect(ansRes.status).toBe(200);

      // Claimant CANNOT approve their own verification (403)
      const selfApprove = await fetch(
        `${BASE_URL}/api/v1/verifications/${verificationId}/review`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: claimantCookie,
          },
          body: JSON.stringify({ decision: "APPROVED" }),
        }
      );
      expect(selfApprove.status).toBe(403);

      // Finder approves verification
      const finderApprove = await fetch(
        `${BASE_URL}/api/v1/verifications/${verificationId}/review`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: finderCookie,
          },
          body: JSON.stringify({ decision: "APPROVED" }),
        }
      );
      expect(finderApprove.status).toBe(200);

      // Fetch recovery & conversation
      const recListRes = await fetch(`${BASE_URL}/api/v1/recoveries`, {
        headers: { Cookie: claimantCookie },
      });
      const recList = (await recListRes.json()) as {
        recoveries: Array<{
          id: string;
          lostItem: { id: string };
          conversation: { id: string } | null;
        }>;
      };
      const rec = recList.recoveries.find((r) => r.lostItem.id === lostItemId);
      expect(rec).toBeDefined();
      recoveryId = rec!.id;
      conversationId = rec!.conversation!.id;

      // Outsider CANNOT access private conversation (403)
      const outsiderChat = await fetch(
        `${BASE_URL}/api/v1/conversations/${conversationId}/messages`,
        { headers: { Cookie: outsiderCookie } }
      );
      expect(outsiderChat.status).toBe(403);

      // Claimant sends message & schedules handover
      const msgRes = await fetch(
        `${BASE_URL}/api/v1/conversations/${conversationId}/messages`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: claimantCookie,
          },
          body: JSON.stringify({ body: "Thank you! Meeting at Library Desk." }),
        }
      );
      expect(msgRes.status).toBe(201);

      const schedRes = await fetch(
        `${BASE_URL}/api/v1/recoveries/${recoveryId}/schedule`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Cookie: finderCookie,
          },
          body: JSON.stringify({
            handoverLocation: "University Library Security Desk",
            handoverAt: new Date(Date.now() + 3600_000).toISOString(),
          }),
        }
      );
      expect(schedRes.status).toBe(200);

      // Dual-party confirmation
      const c1 = await fetch(
        `${BASE_URL}/api/v1/recoveries/${recoveryId}/confirm`,
        { method: "POST", headers: { Cookie: claimantCookie } }
      );
      expect(c1.status).toBe(200);

      const c2 = await fetch(
        `${BASE_URL}/api/v1/recoveries/${recoveryId}/confirm`,
        { method: "POST", headers: { Cookie: finderCookie } }
      );
      expect(c2.status).toBe(200);
      const c2Json = (await c2.json()) as {
        recovery: { status: string };
      };
      expect(c2Json.recovery.status).toBe("RECOVERY_COMPLETED");

      // Notifications were created for claimant & finder
      const notifRes = await fetch(`${BASE_URL}/api/v1/notifications`, {
        headers: { Cookie: claimantCookie },
      });
      const notifJson = (await notifRes.json()) as {
        notifications: Array<{ id: string }>;
      };
      expect(notifJson.notifications.length).toBeGreaterThan(0);
    }, 90_000);
  }
);
