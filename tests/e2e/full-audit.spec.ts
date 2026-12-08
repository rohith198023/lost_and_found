import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const UNIQUE = randomUUID();
const OWNER_EMAIL = `owner.${UNIQUE}@example.com`;
const FINDER_EMAIL = `finder.${UNIQUE}@example.com`;
const THIRD_EMAIL = `third.${UNIQUE}@example.com`;
const PASSWORD = "AuditPassword2026!";

const VALID_WEBP_BUFFER = readFileSync(
  join(process.cwd(), "public", "images", "demo", "headphones-lost.webp")
);

function attachErrorListeners(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") {
      consoleErrors.push(msg.text());
    }
  });
  page.on("response", async (res) => {
    if (res.status() >= 500) {
      const body = await res.text().catch(() => "");
      serverErrors.push(`${res.status()} ${res.url()} ${body}`);
    }
  });

  return { pageErrors, consoleErrors, serverErrors };
}

async function expectNoAxeViolations(page: Page, route: string) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
    .analyze();
  expect(results.violations, `${route} WCAG violations`).toEqual([]);
}

test.describe.serial("Complete E2E Feature Audit", () => {
  let lostItemId = "";
  let foundItemId = "";
  let matchId = "";
  let verificationId = "";
  let recoveryId = "";
  let conversationId = "";
  let uploadedImageId = "";

  test("1. Public & Auth pages render without errors and pass WCAG 2.2 AA", async ({
    page,
  }) => {
    const routes = [
      "/",
      "/explore",
      "/login",
      "/register",
      "/forgot-password",
      "/reset-password",
      "/verify-email",
    ];

    for (const route of routes) {
      const errs = attachErrorListeners(page);
      const res = await page.goto(route, { waitUntil: "networkidle" });
      expect(res?.status(), `${route} HTTP status`).toBeLessThan(400);
      expect(errs.pageErrors, `${route} pageErrors`).toEqual([]);
      expect(errs.serverErrors, `${route} serverErrors`).toEqual([]);

      await expectNoAxeViolations(page, route);

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth
      );
      expect(overflow, `${route} horizontal overflow`).toBe(false);
    }
  });

  test("2. Location & Image Upload APIs work and validate inputs", async ({
    request,
  }) => {
    // Location search
    const searchRes = await request.get("/api/v1/location/search?q=Seattle");
    expect(searchRes.status()).toBe(200);
    const searchJson = await searchRes.json();
    expect(Array.isArray(searchJson.results)).toBe(true);
    expect(searchJson.results.length).toBeGreaterThan(0);

    // Location reverse
    const revRes = await request.get(
      "/api/v1/location/reverse?lat=47.6114&lng=-122.3375"
    );
    expect(revRes.status()).toBe(200);
    const revJson = await revRes.json();
    expect(revJson.result?.formattedAddress).toBeTruthy();

    // Unauthenticated image upload should be rejected
    const unauthImg = await request.post("/api/v1/images");
    expect(unauthImg.status()).toBe(401);
  });

  test("3. Owner Registration, Login, Profile, and Lost Item Wizard", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const errs = attachErrorListeners(page);

    // Register Owner via UI
    await page.goto("/register");
    await page.getByLabel(/Full name/i).fill("Audit Owner");
    await page.getByLabel(/Email address/i).fill(OWNER_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Create account/i }).click();

    await expect(page.getByText(/Account created!/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: /Verify Email/i }).click();
    await page.waitForURL(/\/verify-email/, { timeout: 10000 });
    await expect(page.getByText(/Email verified/i)).toBeVisible({ timeout: 20000 });
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: /Recovery Command Center/i })
    ).toBeVisible({ timeout: 15000 });
    await expectNoAxeViolations(page, "/dashboard");

    // Check Profile page & update
    await page.goto("/profile");
    await expect(
      page.getByRole("heading", { name: /Profile & Settings/i })
    ).toBeVisible({ timeout: 15000 });
    await expectNoAxeViolations(page, "/profile");
    await page.getByLabel(/City/i).fill("Seattle, WA");
    await page.getByRole("button", { name: /Save Changes/i }).click();
    await expect(page.getByText(/Profile and preferences saved/i)).toBeVisible({
      timeout: 10000,
    });

    // Report Lost Item via 3-step Wizard
    await page.goto("/report/lost");
    await expect(
      page.getByRole("heading", { name: /Report a Lost Belonging/i })
    ).toBeVisible({ timeout: 15000 });
    await expectNoAxeViolations(page, "/report/lost");

    await expect(page.locator("#categoryId")).toBeEnabled({
      timeout: 15000,
    });
    await page.getByLabel(/Item title/i).fill(`Sony WH-1000XM5 Headphones ${UNIQUE}`);
    await page
      .getByLabel(/Public description/i)
      .fill(
        "Lost my matte black Sony WH-1000XM5 noise cancelling headphones in a hard gray carrying case near Westlake Station."
      );
    await page.getByLabel(/Brand/i).fill("Sony");
    await page.getByLabel(/Model/i).fill("WH-1000XM5");
    await page.getByLabel(/Primary Color/i).fill("Black");
    await page.getByRole("button", { name: /Next step/i }).click();

    // Step 2: Location & Time
    await page
      .locator("#location-autocomplete")
      .fill("Westlake Link Light Rail Station, Seattle, WA");
    await page.getByRole("button", { name: /Next step/i }).click();

    // Step 3: Private details & submit
    await page
      .getByLabel(/Private Verification Details/i)
      .fill("Sticker of a blue mountain inside the left earcup case pocket; serial ends in 7742.");
    await page.getByRole("button", { name: /Submit Lost Report/i }).click();

    try {
      await page.waitForURL(/\/items\//, { timeout: 20000 });
    } catch (e) {
      expect(errs.serverErrors, "Server errors before waitForURL timeout").toEqual([]);
      throw e;
    }
    lostItemId = page.url().split("/items/")[1].split("?")[0];
    expect(lostItemId).toBeTruthy();

    await expect(
      page.getByRole("heading", { name: new RegExp(`Sony WH-1000XM5 Headphones ${UNIQUE}`) })
    ).toBeVisible({ timeout: 15000 });
    // Owner sees their own private details
    await expect(page.getByText(/serial ends in 7742/i).first()).toBeVisible();

    // Test Image Upload attached to lostItemId
    const uploadRes = await page.request.post("/api/v1/images", {
      multipart: {
        itemId: lostItemId,
        isPrimary: "true",
        file: {
          name: "evidence.webp",
          mimeType: "image/webp",
          buffer: VALID_WEBP_BUFFER,
        },
      },
    });
    expect(uploadRes.status(), "Valid WebP upload").toBe(201);
    const uploadJson = await uploadRes.json();
    expect(uploadJson.image?.url).toBeTruthy();
    uploadedImageId = uploadJson.image.id;

    // Verify uploaded image can be fetched
    const imgFetch = await page.request.get(uploadJson.image.url);
    expect(imgFetch.status()).toBe(200);

    // Test invalid file upload (magic bytes mismatch)
    const badUpload = await page.request.post("/api/v1/images", {
      multipart: {
        itemId: lostItemId,
        file: {
          name: "fake.jpg",
          mimeType: "image/jpeg",
          buffer: Buffer.from("not-an-image-at-all"),
        },
      },
    });
    expect(badUpload.status()).toBe(400);

    // Logout
    await page.request.post("/api/v1/auth/logout");

    // Unauthenticated user must NOT see privateDetails
    const pubRes = await page.request.get(`/api/v1/items/${lostItemId}`);
    expect(pubRes.status()).toBe(200);
    const pubJson = await pubRes.json();
    expect(pubJson.item.privateDetails).toBeFalsy();

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("4. Finder Registration, Found Item Wizard, Explore Filters & Map", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const errs = attachErrorListeners(page);

    // Register Finder via UI
    await page.goto("/register");
    await page.getByLabel(/Full name/i).fill("Audit Finder");
    await page.getByLabel(/Email address/i).fill(FINDER_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Create account/i }).click();
    await expect(page.getByText(/Account created!/i)).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: /Go to Dashboard/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    // Report Found Item via 3-step Wizard
    await page.goto("/report/found");
    await expect(
      page.getByRole("heading", { name: /Report a Found Item/i })
    ).toBeVisible({ timeout: 15000 });

    await expect(page.locator("#categoryId")).toBeEnabled({
      timeout: 15000,
    });
    await page
      .getByLabel(/Item title/i)
      .fill(`Black Sony WH-1000XM5 in gray case ${UNIQUE}`);
    await page
      .getByLabel(/Public description/i)
      .fill(
        "Found matte black Sony WH-1000XM5 headphones inside a gray hard shell case on a bench at Westlake Station."
      );
    await page.getByLabel(/Brand/i).fill("Sony");
    await page.getByLabel(/Model/i).fill("WH-1000XM5");
    await page.getByLabel(/Primary Color/i).fill("Black");
    await page.getByRole("button", { name: /Next step/i }).click();

    await page
      .locator("#location-autocomplete")
      .fill("Westlake Transit Mezzanine, Seattle, WA");
    await page.getByRole("button", { name: /Next step/i }).click();

    await page
      .getByLabel(/Private Verification Details/i)
      .fill("Blue mountain sticker inside case pocket and serial ending in 7742.");
    await page.getByRole("button", { name: /Submit Found Report/i }).click();

    try {
      await page.waitForURL(/\/items\//, { timeout: 20000 });
    } catch (e) {
      expect(errs.serverErrors, "Server errors before waitForURL timeout").toEqual([]);
      throw e;
    }
    foundItemId = page.url().split("/items/")[1].split("?")[0];
    expect(foundItemId).toBeTruthy();

    // Explore page search, type filter, and map view
    await page.goto("/explore");
    await page.getByLabel("Search items").fill(UNIQUE);
    await expect(
      page.getByText(new RegExp(`Sony WH-1000XM5 Headphones ${UNIQUE}`))
    ).toBeVisible({ timeout: 10000 });

    // Switch to Map View
    await page.getByRole("button", { name: /Map & Coordinates/i }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible({
      timeout: 10000,
    });

    await page.request.post("/api/v1/auth/logout");
    const publicFoundRes = await page.request.get(
      `/api/v1/items/${foundItemId}`
    );
    expect(publicFoundRes.status()).toBe(200);
    const publicFoundItem = (await publicFoundRes.json()).item;
    expect(publicFoundItem.locationDescription).not.toContain(
      "Westlake Transit Mezzanine"
    );
    expect(publicFoundItem.latitude).toBe(
      Number(Number(publicFoundItem.latitude).toFixed(2))
    );
    expect(publicFoundItem.longitude).toBe(
      Number(Number(publicFoundItem.longitude).toFixed(2))
    );

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("5. AI Matching, Agentic Verification, Messaging, Handover & Completion", async ({
    page,
  }) => {
    test.setTimeout(120000);
    const errs = attachErrorListeners(page);

    // Login as Owner via UI
    await page.goto("/login");
    // First test wrong password error handling
    await page.getByLabel(/Email address/i).fill(OWNER_EMAIL);
    await page.locator('input[name="password"]').fill("WrongPassword123!");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 10000 });

    // Now login with correct password
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    // Run AI Matching on lost item
    const runMatchRes = await page.request.post("/api/v1/matches/run", {
      data: { itemId: lostItemId },
    });
    expect(runMatchRes.status()).toBe(200);

    // Open Matching Center
    await page.goto("/matches");
    await expect(
      page.getByRole("heading", { name: /AI Matching Center/i })
    ).toBeVisible();
    await expect(
      page.getByText(new RegExp(`Sony WH-1000XM5.*${UNIQUE}`)).first()
    ).toBeVisible({ timeout: 15000 });

    // Fetch matches API to get matchId
    const matchesRes = await page.request.get("/api/v1/matches");
    expect(matchesRes.status()).toBe(200);
    const matchesJson = await matchesRes.json();
    const targetMatch = matchesJson.data.find(
      (m: { lostItem: { id: string }; foundItem: { id: string } }) =>
        m.lostItem.id === lostItemId && m.foundItem.id === foundItemId
    );
    expect(targetMatch).toBeTruthy();
    expect(targetMatch.foundItem.locationDescription).not.toContain(
      "Westlake Transit Mezzanine"
    );
    matchId = targetMatch.id;

    // Start Ownership Verification
    const verCreateRes = await page.request.post("/api/v1/verifications", {
      data: { matchId },
    });
    expect([200, 201]).toContain(verCreateRes.status());
    const verCreateJson = await verCreateRes.json();
    verificationId = verCreateJson.verification.id;
    expect(verCreateJson.verification.questions.length).toBeGreaterThan(0);

    // Verify expectedHintPrivate is NOT leaked to claimant
    for (const q of verCreateJson.verification.questions) {
      expect(q.expectedHintPrivate).toBeUndefined();
    }

    // Visit /verifications UI and submit answers
    await page.goto("/verifications");
    await expect(
      page.getByRole("heading", { name: /Ownership Verification/i })
    ).toBeVisible();

    const answerPayload = {
      answers: verCreateJson.verification.questions.map(
        (q: { id: string }) => ({
          questionId: q.id,
          answerText:
            "There is a blue mountain sticker inside the left earcup case pocket and the serial number ends in 7742.",
        })
      ),
    };
    const ansRes = await page.request.post(
      `/api/v1/verifications/${verificationId}/answers`,
      { data: answerPayload }
    );
    expect(ansRes.status()).toBe(200);

    // Switch to Finder to review & approve verification
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(FINDER_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    const reviewRes = await page.request.post(
      `/api/v1/verifications/${verificationId}/review`,
      {
        data: {
          decision: "APPROVED",
          reviewNotes: "Verified sticker and serial suffix.",
        },
      }
    );
    expect(reviewRes.status()).toBe(200);

    // Check Recoveries page
    await page.goto("/recoveries");
    await expect(
      page.getByRole("heading", { name: /Recovery Center/i })
    ).toBeVisible({ timeout: 15000 });

    const recListRes = await page.request.get("/api/v1/recoveries");
    expect(recListRes.status()).toBe(200);
    const recListJson = await recListRes.json();
    const rec = recListJson.recoveries.find(
      (r: { matchId: string }) => r.matchId === matchId
    );
    expect(rec).toBeTruthy();
    recoveryId = rec.id;

    // Open Recovery detail page
    await page.goto(`/recoveries/${recoveryId}`);
    await expect(page.getByText(/OWNERSHIP[ _]CONFIRMED/i).first()).toBeVisible({
      timeout: 15000,
    });

    const recDetailRes = await page.request.get(`/api/v1/recoveries/${recoveryId}`);
    expect(recDetailRes.status()).toBe(200);
    const recDetailJson = await recDetailRes.json();
    conversationId = recDetailJson.recovery.conversation.id;
    expect(conversationId).toBeTruthy();

    // Finder sends a message
    const msgRes = await page.request.post(
      `/api/v1/conversations/${conversationId}/messages`,
      { data: { body: "Hi! I can meet at Westlake Station security desk tomorrow." } }
    );
    expect(msgRes.status()).toBe(201);

    // Finder schedules handover
    const tomorrow = new Date(Date.now() + 86400000).toISOString();
    const schedRes = await page.request.post(
      `/api/v1/recoveries/${recoveryId}/schedule`,
      {
        data: {
          handoverLocation: "Westlake Station Security Desk",
          handoverAt: tomorrow,
          handoverNotes: "Ask for Samira at the main booth.",
        },
      }
    );
    expect(schedRes.status()).toBe(200);

    // Finder confirms handover
    const finderConfirm = await page.request.post(
      `/api/v1/recoveries/${recoveryId}/confirm`
    );
    expect(finderConfirm.status()).toBe(200);

    // Switch to Owner to confirm handover & check Notifications
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/login", {
      data: { email: OWNER_EMAIL, password: PASSWORD },
    });

    const ownerConfirm = await page.request.post(
      `/api/v1/recoveries/${recoveryId}/confirm`
    );
    expect(ownerConfirm.status()).toBe(200);
    const completedJson = await ownerConfirm.json();
    expect(completedJson.recovery.status).toBe("RECOVERY_COMPLETED");

    // Check Notifications page
    await page.goto("/notifications");
    await expect(
      page.getByRole("heading", { name: /Notifications/i })
    ).toBeVisible();

    // Non-admin rejected from admin endpoint
    const nonAdminRes = await page.request.get("/api/v1/admin/overview");
    expect(nonAdminRes.status()).toBe(403);

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("6. Third-party cannot access private conversation; Admin console works", async ({
    page,
  }) => {
    // Register 3rd user and verify 403 on private conversation
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: {
        name: "Third Party",
        email: THIRD_EMAIL,
        password: PASSWORD,
      },
    });
    const categoriesRes = await page.request.get("/api/v1/items/categories");
    const categoriesJson = await categoriesRes.json();
    const imageClaim = await page.request.post("/api/v1/items/lost", {
      headers: { "Idempotency-Key": randomUUID() },
      data: {
        title: `Unauthorized image claim ${UNIQUE}`,
        categoryId: categoriesJson.categories[0].id,
        description: "Testing that uploaded evidence cannot be taken over.",
        eventAt: new Date().toISOString(),
        locationDescription: "Seattle, Washington",
        latitude: 47.61,
        longitude: -122.34,
        imageIds: [uploadedImageId],
      },
    });
    expect(imageClaim.status()).toBe(403);

    const thirdMsg = await page.request.get(
      `/api/v1/conversations/${conversationId}/messages`
    );
    expect(thirdMsg.status()).toBe(403);

    // Login as Admin (from seed) and check /admin
    await page.request.post("/api/v1/auth/logout");
    const adminLogin = await page.request.post("/api/v1/auth/login", {
      data: {
        email: "admin@lostfound.local",
        password: "DetectiveDemo2026!",
      },
    });
    if (adminLogin.ok()) {
      const errs = attachErrorListeners(page);
      await page.goto("/admin");
      await expect(
        page.getByRole("heading", { name: /Administration & Governance Console/i })
      ).toBeVisible({ timeout: 15000 });
      expect(errs.pageErrors).toEqual([]);
      expect(errs.serverErrors).toEqual([]);
    }
  });

  test("7. Forgot Password -> Reset Password end-to-end UI flow", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const errs = attachErrorListeners(page);
    const resetEmail = `reset.${UNIQUE}@example.com`;
    const newPassword = "NewAuditPassword2026!";

    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: { name: "Reset Tester", email: resetEmail, password: PASSWORD },
    });
    await page.request.post("/api/v1/auth/logout");

    await page.goto("/forgot-password");
    await page.getByLabel(/Email address/i).fill(resetEmail);
    await page.getByRole("button", { name: /Send reset link/i }).click();

    await expect(
      page.getByRole("link", { name: /Continue to Reset Password/i })
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Continue to Reset Password/i }).click();

    await page.waitForURL(/\/reset-password\?token=/, { timeout: 10000 });
    await page.getByLabel(/New password/i).fill(newPassword);
    await page.getByRole("button", { name: /Update password/i }).click();

    await expect(
      page.getByText(/Your password has been updated/i)
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Sign in with new password/i }).click();
    await page.waitForURL(/\/login/, { timeout: 10000 });

    // Old password must fail
    await page.getByLabel(/Email address/i).fill(resetEmail);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 10000 });

    // New password must succeed
    await page.locator('input[name="password"]').fill(newPassword);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("8. UI-driven Matching, Verification, Chat, Scheduling, Handover, Notifications & Dispute", async ({
    page,
  }) => {
    test.setTimeout(240000);
    const errs = attachErrorListeners(page);
    const uiOwnerEmail = `ui.owner.${UNIQUE}@example.com`;
    const uiFinderEmail = `ui.finder.${UNIQUE}@example.com`;

    const catsRes = await page.request.get("/api/v1/items/categories");
    const categoryId = (await catsRes.json()).categories[0].id;

    // Register UI Finder & create Found item
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: { name: "UI Finder", email: uiFinderEmail, password: PASSWORD },
    });
    const foundRes = await page.request.post("/api/v1/items/found", {
      headers: { "Idempotency-Key": randomUUID() },
      data: {
        categoryId,
        title: `Silver Leica Camera ${UNIQUE}`,
        description:
          "Found a silver Leica M6 rangefinder camera in a brown leather half-case near Pike Place Market.",
        privateDetails: "Serial number on hotshoe ends in 9182 and red dot has small scratch.",
        brand: "Leica",
        model: "M6",
        color: "Silver",
        locationDescription: "Pike Place Market, Seattle, WA",
        latitude: 47.6097,
        longitude: -122.3422,
        eventAt: new Date(Date.now() - 3600000).toISOString(),
      },
    });
    expect(foundRes.status()).toBe(201);

    // Register UI Owner & create Lost item
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: { name: "UI Owner", email: uiOwnerEmail, password: PASSWORD },
    });
    const lostRes = await page.request.post("/api/v1/items/lost", {
      headers: { "Idempotency-Key": randomUUID() },
      data: {
        categoryId,
        title: `Lost Leica M6 Camera ${UNIQUE}`,
        description:
          "Lost my silver Leica M6 film camera with brown leather half-case at Pike Place Market.",
        privateDetails: "Hotshoe serial ends in 9182, scratch on the red Leica dot.",
        brand: "Leica",
        model: "M6",
        color: "Silver",
        locationDescription: "Pike Place Market Entrance, Seattle, WA",
        latitude: 47.6095,
        longitude: -122.342,
        eventAt: new Date(Date.now() - 7200000).toISOString(),
      },
    });
    expect(lostRes.status()).toBe(201);
    const uiLostId = (await lostRes.json()).item.id;

    // Dashboard WCAG check
    await page.goto("/dashboard");
    await expect(
      page.getByRole("heading", { name: /Recovery Command Center/i })
    ).toBeVisible({ timeout: 15000 });
    const dashAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(dashAxe.violations, "/dashboard WCAG violations").toEqual([]);

    // Run AI Matching via UI button
    await page.goto(`/items/${uiLostId}`);
    await page.getByRole("button", { name: /Run AI Matching/i }).click();
    await expect(page.getByText(/AI matching complete:/i)).toBeVisible({
      timeout: 45000,
    });

    // Matches UI: filter & Start Ownership Verification button
    await page.getByRole("link", { name: /View Matches in Matching Center/i }).click();
    await page.waitForURL(/\/matches/, { timeout: 10000 });
    await expect(
      page.getByText(new RegExp(`Silver Leica Camera ${UNIQUE}`)).first()
    ).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: /Strong \(85%\+\)/i }).click();
    await page.getByRole("button", { name: /All Tiers/i }).click();
    await page.getByRole("button", { name: /Start Ownership Verification/i }).first().click();

    // Verifications UI: fill answers & submit
    await page.waitForURL(/\/verifications/, { timeout: 25000 });
    await expect(
      page.getByRole("heading", { name: /Ownership Verification Center/i })
    ).toBeVisible();
    const textareas = page.locator("textarea");
    await expect(textareas.first()).toBeVisible({ timeout: 15000 });
    const qCount = await textareas.count();
    expect(qCount).toBeGreaterThan(0);
    for (let i = 0; i < qCount; i++) {
      await textareas
        .nth(i)
        .fill("Hotshoe serial ends in 9182 and there is a small scratch on the red Leica dot.");
    }
    await page.getByRole("button", { name: /Submit Verification Answers/i }).click();
    await expect(page.getByText(/Answer:/i).first()).toBeVisible({ timeout: 30000 });

    // Finder logs in and approves in UI
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(uiFinderEmail);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    await page.goto("/verifications");
    await expect(
      page.getByRole("button", { name: /Approve Ownership/i }).first()
    ).toBeVisible({ timeout: 15000 });
    await page.getByRole("button", { name: /Approve Ownership/i }).first().click();
    await expect(
      page.getByRole("link", { name: /Coordinate Handover in Recovery Center/i }).first()
    ).toBeVisible({ timeout: 15000 });

    // Recovery Center -> detail page
    await page.getByRole("link", { name: /Coordinate Handover in Recovery Center/i }).first().click();
    await page.waitForURL(/\/recoveries/, { timeout: 10000 });
    await page.getByText(new RegExp(`Lost Leica M6 Camera ${UNIQUE}`)).first().click();
    await page.waitForURL(/\/recoveries\//, { timeout: 10000 });
    const uiRecoveryId = page.url().split("/recoveries/")[1].split("?")[0];

    // Send chat message in UI & check WCAG on /recoveries/[id]
    const recAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(recAxe.violations, "/recoveries/[id] WCAG violations").toEqual([]);

    await page.getByPlaceholder(/Write a message/i).fill("Hello! I have your Leica camera safe.");
    await page.getByRole("button", { name: /Send message/i }).click();
    await expect(
      page.getByText("Hello! I have your Leica camera safe.")
    ).toBeVisible({ timeout: 10000 });

    // Schedule handover in UI
    await page.getByLabel(/Safe public handover location/i).fill("Pike Place Security Office");
    const tomorrowLocal = new Date(Date.now() + 86400000).toISOString().slice(0, 16);
    await page.getByLabel(/Proposed date & time/i).fill(tomorrowLocal);
    await page.getByLabel(/Notes \(optional\)/i).fill("Bring photo ID");
    await page.getByRole("button", { name: /Schedule \/ Update Handover/i }).click();
    await expect(page.getByText(/HANDOVER SCHEDULED/i).first()).toBeVisible({
      timeout: 10000,
    });

    // Finder confirms handover in UI
    await page.getByRole("button", { name: /Confirm Item Handover Completed/i }).click();
    await expect(page.getByText(/\(Confirmed handover\)/i).first()).toBeVisible({
      timeout: 10000,
    });

    // Owner confirms handover in UI & checks Notifications UI
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(uiOwnerEmail);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    await page.goto(`/recoveries/${uiRecoveryId}`);
    await page.getByRole("button", { name: /Confirm Item Handover Completed/i }).click();
    await expect(page.getByText(/RECOVERY COMPLETED/i).first()).toBeVisible({
      timeout: 15000,
    });

    // Notifications UI: Mark all read
    await page.goto("/notifications");
    await expect(page.getByRole("heading", { name: /Notifications/i })).toBeVisible();
    const markAllBtn = page.getByRole("button", { name: /Mark all read/i });
    if (await markAllBtn.isVisible()) {
      await markAllBtn.click();
      await expect(page.getByText(/0 unread alerts\./i)).toBeVisible({
        timeout: 10000,
      });
    }

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("9. Item Close/Delete, Report Listing, and Admin Mutations (User/Report/Category)", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const errs = attachErrorListeners(page);

    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/login", {
      data: { email: OWNER_EMAIL, password: PASSWORD },
    });

    const catsRes = await page.request.get("/api/v1/items/categories");
    const categoryId = (await catsRes.json()).categories[0].id;

    const tempRes = await page.request.post("/api/v1/items/lost", {
      headers: { "Idempotency-Key": randomUUID() },
      data: {
        categoryId,
        title: `Temp Wallet ${UNIQUE}`,
        description: "Temporary wallet report to test close and delete flows in UI.",
        locationDescription: "Seattle Downtown",
        latitude: 47.6062,
        longitude: -122.3321,
        eventAt: new Date(Date.now() - 3600000).toISOString(),
      },
    });
    expect(tempRes.status(), await tempRes.text()).toBe(201);
    const tempId = (await tempRes.json()).item.id;

    // Close & Remove item in UI
    await page.goto(`/items/${tempId}`);
    await page.getByRole("button", { name: /Close Report/i }).click();
    await expect(page.getByText("CLOSED").first()).toBeVisible({ timeout: 10000 });

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: /Remove/i }).click();
    await page.waitForURL(/\/explore/, { timeout: 10000 });

    // Report foundItemId via UI prompt
    await page.goto(`/items/${foundItemId}`);
    page.on("dialog", async (dialog) => {
      if (dialog.type() === "prompt") {
        await dialog.accept("Automated audit moderation test report description.");
      } else {
        await dialog.accept();
      }
    });
    await page.getByRole("button", { name: /Report Listing/i }).click();
    await page.waitForTimeout(1000);

    // Admin logs in and tests User Suspend/Activate, Report Resolve, and Category Creation
    await page.request.post("/api/v1/auth/logout");
    const adminLogin = await page.request.post("/api/v1/auth/login", {
      data: {
        email: "admin@lostfound.local",
        password: "DetectiveDemo2026!",
      },
    });
    expect(adminLogin.ok()).toBe(true);

    await page.goto("/admin");
    await expect(
      page.getByRole("heading", { name: /Administration & Governance Console/i })
    ).toBeVisible({ timeout: 15000 });

    const adminAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(adminAxe.violations, "/admin WCAG violations").toEqual([]);

    // Resolve the OPEN report
    const resolveBtn = page.getByRole("button", { name: /^Resolve$/i }).first();
    await expect(resolveBtn).toBeVisible({ timeout: 10000 });
    await resolveBtn.click();

    // Suspend & re-activate first non-admin user
    const suspendBtn = page.getByRole("button", { name: /^Suspend$/i }).first();
    await expect(suspendBtn).toBeVisible({ timeout: 10000 });
    await suspendBtn.click();
    const activateBtn = page.getByRole("button", { name: /^Activate$/i }).first();
    await expect(activateBtn).toBeVisible({ timeout: 10000 });
    await activateBtn.click();

    // Create a new category
    const catSlug = `audit-cat-${UNIQUE}`;
    await page.getByLabel(/Category Name/i).fill(`Audit Cat ${UNIQUE}`);
    await page.getByLabel(/Slug/i).fill(catSlug);
    await page.getByRole("button", { name: /Add Category/i }).click();
    await expect(page.getByText(new RegExp(`Audit Cat ${UNIQUE}`))).toBeVisible({
      timeout: 10000,
    });

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });
});
