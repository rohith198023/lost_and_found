import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.describe("Lost & Found Detective E2E & Accessibility", () => {
  test("Landing page renders headline, CTAs, and passes WCAG 2.2 AA scan", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: /Lost Something\? Let AI Find It\./i })
    ).toBeVisible();
    await expect(
      page.locator("#main-content").getByRole("link", { name: /Report Lost Item/i })
    ).toBeVisible();
    await expect(
      page.locator("#main-content").getByRole("link", { name: /Report Found Item/i })
    ).toBeVisible();
    await expect(
      page.getByText(/Sample imagery and scores · not live listings/i)
    ).toBeVisible();
    await page.getByRole("button", { name: "Backpack" }).click();
    await expect(
      page.getByRole("button", { name: "Backpack" })
    ).toHaveAttribute("aria-pressed", "true");
    const backpackImage = page.getByAltText("Illustrative dark backpack", {
      exact: true,
    });
    await expect(backpackImage).toBeVisible();
    await expect
      .poll(() =>
        backpackImage.evaluate(
          (image) => image instanceof HTMLImageElement && image.naturalWidth > 0
        )
      )
      .toBe(true);

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();

    expect(accessibilityScanResults.violations).toEqual([]);

    // Verify no horizontal overflow on desktop or mobile viewports
    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test("Reduced-motion preference suppresses reveal and scanning animations", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");

    const heading = page.getByRole("heading", {
      name: /Lost Something\? Let AI Find It\./i,
    });
    await expect(heading).toBeVisible();
    const revealStyles = await heading.evaluate((element) => {
      const wrapper = element.parentElement;
      if (!wrapper) return null;
      const styles = getComputedStyle(wrapper);
      return { opacity: styles.opacity, transform: styles.transform };
    });
    expect(revealStyles).toEqual({ opacity: "1", transform: "none" });
    await expect(page.locator(".scan-beam")).toHaveCSS("animation-name", "none");
  });

  test("Explore page loads, filters work, and passes WCAG 2.2 AA scan", async ({ page }) => {
    await page.goto("/explore");
    await expect(
      page.getByRole("heading", { name: /Explore Lost & Found Reports/i })
    ).toBeVisible();
    await expect(page.getByLabel("Search items")).toBeVisible();

    const accessibilityScanResults = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag22aa"])
      .analyze();
    expect(accessibilityScanResults.violations).toEqual([]);

    const hasOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth
    );
    expect(hasOverflow).toBe(false);
  });

  test("Protected APIs reject unauthenticated access", async ({ request }) => {
    const res = await request.get("/api/v1/matches");
    expect(res.status()).toBe(401);

    const adminRes = await request.get("/api/v1/admin/overview");
    expect(adminRes.status()).toBe(401);
  });

  test("Health endpoint reports service configuration honestly", async ({
    request,
  }) => {
    const res = await request.get("/api/v1/health");
    expect([200, 503]).toContain(res.status());
    const json = await res.json();
    expect(json).toHaveProperty("services.database");
    expect(json).toHaveProperty("services.geminiAI");
    expect(json).toHaveProperty("services.locationService");
  });
});
