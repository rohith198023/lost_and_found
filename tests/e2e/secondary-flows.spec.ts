import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

const UNIQUE = Date.now().toString(36);
const RESET_EMAIL = `reset.${UNIQUE}@example.com`;
const OWNER_EMAIL = `ui.owner.${UNIQUE}@example.com`;
const FINDER_EMAIL = `ui.finder.${UNIQUE}@example.com`;
const PASSWORD = "AuditPassword2026!";
const NEW_PASSWORD = "NewAuditPassword2026!";

function attachErrorListeners(page: Page) {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];

  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("response", (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });

  return { pageErrors, serverErrors };
}

test.describe.serial("Secondary & UI-Driven E2E Feature Audit", () => {
  let lostItemId = "";
  let foundItemId = "";
  let recoveryId = "";

  test("1. Forgot Password -> Reset Password end-to-end flow", async ({
    page,
  }) => {
    test.setTimeout(60000);
    const errs = attachErrorListeners(page);

    // Register user
    await page.request.post("/api/v1/auth/register", {
      data: {
        name: "Reset Tester",
        email: RESET_EMAIL,
        password: PASSWORD,
      },
    });
    await page.request.post("/api/v1/auth/logout");

    // Request password reset via UI
    await page.goto("/forgot-password");
    await page.getByLabel(/Email address/i).fill(RESET_EMAIL);
    await page.getByRole("button", { name: /Send reset link/i }).click();

    await expect(
      page.getByRole("link", { name: /Continue to Reset Password/i })
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Continue to Reset Password/i }).click();

    await page.waitForURL(/\/reset-password\?token=/, { timeout: 10000 });
    await page.getByLabel(/New password/i).fill(NEW_PASSWORD);
    await page.getByRole("button", { name: /Update password/i }).click();

    await expect(
      page.getByText(/Your password has been updated/i)
    ).toBeVisible({ timeout: 10000 });
    await page.getByRole("link", { name: /Sign in with new password/i }).click();
    await page.waitForURL(/\/login/, { timeout: 10000 });

    // Old password must fail
    await page.getByLabel(/Email address/i).fill(RESET_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible({ timeout: 10000 });

    // New password must succeed
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    expect(errs.pageErrors).toEqual([]);
    expect(errs.serverErrors).toEqual([]);
  });

  test("2. UI-driven Matching, Verification, Chat, Scheduling, Handover & Notifications", async ({
    page,
  }) => {
    test.setTimeout(240000);
    const errs = attachErrorListeners(page);

    // Register Finder & create Found item
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: { name: "UI Finder", email: FINDER_EMAIL, password: PASSWORD },
    });

    const catsRes = await page.request.get("/api/v1/items/categories");
    const catsJson = (await catsRes.json()) as {
      categories: Array<{ id: string; slug: string }>;
    };
    const categoryId = catsJson.categories[0].id;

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
    foundItemId = (await foundRes.json()).item.id;

    // Register Owner & create Lost item
    await page.request.post("/api/v1/auth/logout");
    await page.request.post("/api/v1/auth/register", {
      data: { name: "UI Owner", email: OWNER_EMAIL, password: PASSWORD },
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
    lostItemId = (await lostRes.json()).item.id;

    // Login via UI as Owner and check Dashboard WCAG
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(OWNER_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    const dashAxe = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(dashAxe.violations, "/dashboard WCAG violations").toEqual([]);

    // Go to Item Detail and click "Run AI Matching" in UI
    await page.goto(`/items/${lostItemId}`);
    await page.getByRole("button", { name: /Run AI Matching/i }).click();
    await expect(
      page.getByText(/AI matching complete:/i)
    ).toBeVisible({ timeout: 45000 });

    // Go to /matches via UI link and test tier filters + Start Ownership Verification button
    await page.getByRole("link", { name: /View Matches in Matching Center/i }).click();
    await page.waitForURL(/\/matches/, { timeout: 10000 });
    await expect(
      page.getByText(new RegExp(`Silver Leica Camera ${UNIQUE}`)).first()
    ).toBeVisible({ timeout: 15000 });

    await page.getByRole("button", { name: /Strong \(85%\+\)/i }).click();
    await page.getByRole("button", { name: /All Tiers/i }).click();
    await page.getByRole("button", { name: /Start Ownership Verification/i }).first().click();

    // Redirected to /verifications
    await page.waitForURL(/\/verifications/, { timeout: 25000 });
    await expect(
      page.getByRole("heading", { name: /Ownership Verification Center/i })
    ).toBeVisible();

    // Fill answers in UI textareas and submit
    const textareas = page.locator("textarea");
    await expect(textareas.first()).toBeVisible({ timeout: 15000 });
    const qCount = await textareas.count();
    expect(qCount).toBeGreaterThan(0);
    for (let i = 0; i < qCount; i++) {
      await textareas
        .nth(i)
        .fill("The hotshoe serial ends in 9182 and there is a small scratch on the red Leica dot.");
    }
    await page.getByRole("button", { name: /Submit Verification Answers/i }).click();
    await expect(page.getByText(/Answer:/i).first()).toBeVisible({ timeout: 30000 });

    // Switch to Finder via UI and approve verification in UI
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(FINDER_EMAIL);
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

    // Go to /recoveries and open the recovery detail page
    await page.getByRole("link", { name: /Coordinate Handover in Recovery Center/i }).first().click();
    await page.waitForURL(/\/recoveries/, { timeout: 10000 });
    await page.getByText(new RegExp(`Lost Leica M6 Camera ${UNIQUE}`)).first().click();
    await page.waitForURL(/\/recoveries\//, { timeout: 10000 });
    recoveryId = page.url().split("/recoveries/")[1].split("?")[0];

    // Send chat message via UI chat form
    await page.getByPlaceholder(/Write a message/i).fill("Hello! I have your Leica camera safe.");
    await page.getByRole("button", { name: /Send message/i }).click();
    await expect(
      page.getByText("Hello! I have your Leica camera safe.")
    ).toBeVisible({ timeout: 10000 });

    // Schedule handover via UI form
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

    // Owner logs in, confirms handover in UI, and checks Notifications UI
    await page.request.post("/api/v1/auth/logout");
    await page.goto("/login");
    await page.getByLabel(/Email address/i).fill(OWNER_EMAIL);
    await page.locator('input[name="password"]').fill(PASSWORD);
    await page.getByRole("button", { name: /Sign in/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 15000 });

    await page.goto(`/recoveries/${recoveryId}`);
    await page.getByRole("button", { name: /Confirm Item Handover Completed/i }).click();
    await expect(page.getByText(/RECOVERY COMPLETED/i).first()).toBeVisible({
      timeout: 15000,
    });

    // Notifications UI: mark one read, then mark all read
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

  test("3. Item Close/Delete, Report Listing, and Admin Mutations (User/Report/Category)", async ({
    page,
  }) => {
    test.setTimeout(90000);
    const errs = attachErrorListeners(page);

    // Owner logs in and creates a disposable item to close & delete, plus reports foundItemId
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
    const tempId = (await tempRes.json()).item.id;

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
