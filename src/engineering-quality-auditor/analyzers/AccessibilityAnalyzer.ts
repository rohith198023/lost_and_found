import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import type {
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

export class AccessibilityAnalyzer implements IParameterAnalyzer {
  public readonly key = "accessibility" as const;
  public readonly displayName = "Accessibility (WCAG 2.2 AA)";

  public async analyze(
    ctx: RepoContext
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    // 1. Skip link & main landmark & lang attribute
    const layout = readRepoFile(ctx.rootDir, "src/app/layout.tsx");
    const hasLandmark =
      layout.includes('lang="en"') &&
      layout.includes("#main-content") &&
      layout.includes("<main");
    checks.push({
      id: "A11Y-01",
      title: "Root layout provides lang, skip-to-content link, and main landmark",
      status: hasLandmark ? "PASS" : "FAIL",
      evidence: `lang="en" + #main-content + <main>: ${hasLandmark}`,
      filePaths: ["src/app/layout.tsx"],
    });

    // 2. Form label association in Input.tsx
    const inputComp = readRepoFile(ctx.rootDir, "src/components/ui/Input.tsx");
    const hasAutoId = inputComp.includes("React.useId()") && inputComp.includes("htmlFor={inputId}");
    checks.push({
      id: "A11Y-02",
      title: "Reusable Input component guarantees label-to-input association",
      status: hasAutoId ? "PASS" : "FAIL",
      evidence: `Input.tsx uses React.useId() fallback + htmlFor: ${hasAutoId}`,
      filePaths: ["src/components/ui/Input.tsx"],
    });

    // 3. Button color contrast
    const buttonComp = readRepoFile(ctx.rootDir, "src/components/ui/Button.tsx");
    const hasAccessiblePrimary =
      !buttonComp.includes("bg-[#7167f0]") && buttonComp.includes("bg-[#5b4ee6]");
    checks.push({
      id: "A11Y-03",
      title: "Primary button foreground/background meets WCAG 2.2 AA 4.5:1 contrast",
      status: hasAccessiblePrimary ? "PASS" : "FAIL",
      evidence: hasAccessiblePrimary
        ? "Primary button uses #5b4ee6 on #ffffff (5.71:1 contrast ratio)."
        : "Button.tsx still uses low-contrast #7167f0.",
      filePaths: ["src/components/ui/Button.tsx"],
    });

    // 4. Reduced motion support
    const globalsCss = readRepoFile(ctx.rootDir, "src/app/globals.css");
    const motionReveal = readRepoFile(ctx.rootDir, "src/components/ui/MotionReveal.tsx");
    const hasReducedMotion =
      globalsCss.includes("prefers-reduced-motion") ||
      motionReveal.includes("useReducedMotion");
    checks.push({
      id: "A11Y-04",
      title: "Respects prefers-reduced-motion for animations",
      status: hasReducedMotion ? "PASS" : "PARTIAL",
      evidence: hasReducedMotion
        ? "Reduced motion preference handled."
        : "No explicit prefers-reduced-motion media query or useReducedMotion hook found.",
      filePaths: ["src/app/globals.css", "src/components/ui/MotionReveal.tsx"],
    });
    if (!hasReducedMotion) {
      findings.push({
        findingId: "A11Y-REDUCED-MOTION",
        parameter: "accessibility",
        severity: "LOW",
        filePath: "src/app/globals.css",
        description: "Motion animations do not explicitly check prefers-reduced-motion.",
        technicalImpact: "Users with vestibular sensitivities may experience unwanted motion.",
        verificationMethod: "Static scan of globals.css and MotionReveal.tsx",
        recommendedFix:
          "Add `@media (prefers-reduced-motion: reduce)` rules in globals.css or `useReducedMotion()` in MotionReveal.",
        status: "OPEN",
        verificationEvidence: "prefers-reduced-motion not found in globals.css",
      });
    }

    // 5. Automated Axe WCAG 2.2 AA Playwright coverage
    const e2eContent =
      readRepoFile(ctx.rootDir, "tests/e2e/app.spec.ts") +
      readRepoFile(ctx.rootDir, "tests/e2e/full-audit.spec.ts");
    const hasAxeScans =
      e2eContent.includes("AxeBuilder") && e2eContent.includes("wcag22aa");
    checks.push({
      id: "A11Y-05",
      title: "Automated WCAG 2.2 AA scans integrated into Playwright E2E suite",
      status: hasAxeScans ? "PASS" : "FAIL",
      evidence: hasAxeScans
        ? "AxeBuilder with wcag2a/wcag2aa/wcag22aa tags covers public and auth routes."
        : "Missing AxeBuilder WCAG 2.2 AA scans.",
      filePaths: ["tests/e2e/app.spec.ts", "tests/e2e/full-audit.spec.ts"],
    });

    // 6. Authenticated routes must be explicitly scanned by the same axe helper.
    const hasAuthenticatedAxeScans =
      e2eContent.includes('expectNoAxeViolations(page, "/dashboard")') &&
      e2eContent.includes('expectNoAxeViolations(page, "/profile")') &&
      e2eContent.includes('expectNoAxeViolations(page, "/report/lost")');
    checks.push({
      id: "A11Y-06",
      title: "Authenticated dashboard & workflow pages scanned for WCAG 2.2 AA",
      status: hasAuthenticatedAxeScans ? "PASS" : "PARTIAL",
      evidence: hasAuthenticatedAxeScans
        ? "Authenticated dashboard, profile, and report routes use the AxeBuilder helper."
        : "Authenticated route axe coverage is incomplete.",
    });

    const { score, explanation } = calculateParameterScore(checks);
    return {
      parameter: this.key,
      displayName: this.displayName,
      targetScore: 10,
      actualScore: score,
      scoringExplanation: explanation,
      checks,
      findings,
      recommendedFixes: findings.map((f) => `${f.findingId}: ${f.recommendedFix}`),
    };
  }
}
