import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import type {
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

function getContrastRatio(foreground: string, background: string): number | null {
  const luminance = (color: string): number | null => {
    if (!/^[\da-f]{6}$/i.test(color)) return null;
    const channels = color.match(/.{2}/g);
    if (!channels) return null;

    const [red, green, blue] = channels.map((channel) => {
      const value = Number.parseInt(channel, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };

  const foregroundLuminance = luminance(foreground);
  const backgroundLuminance = luminance(background);
  if (foregroundLuminance === null || backgroundLuminance === null) return null;

  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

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
      status: hasLandmark ? "PARTIAL" : "FAIL",
      evidence: `Static source check for lang, skip link, and main landmark=${hasLandmark}; rendered keyboard behavior was not verified.`,
      filePaths: ["src/app/layout.tsx"],
    });

    // 2. Form label association in Input.tsx
    const inputComp = readRepoFile(ctx.rootDir, "src/components/ui/Input.tsx");
    const hasAutoId = inputComp.includes("React.useId()") && inputComp.includes("htmlFor={inputId}");
    checks.push({
      id: "A11Y-02",
      title: "Reusable Input component guarantees label-to-input association",
      status: hasAutoId ? "PARTIAL" : "FAIL",
      evidence: `Static source check for useId and htmlFor association=${hasAutoId}; form behavior was not exercised.`,
      filePaths: ["src/components/ui/Input.tsx"],
    });

    // 3. Button color contrast
    const buttonComp = readRepoFile(ctx.rootDir, "src/components/ui/Button.tsx");
    const primaryColor = buttonComp.match(
      /primary:\s*"bg-\[#([\da-f]{6})\]\s+text-white/i
    )?.[1];
    const primaryContrast = primaryColor
      ? getContrastRatio("ffffff", primaryColor)
      : null;
    const hasAccessiblePrimary =
      primaryContrast !== null && primaryContrast >= 4.5;
    checks.push({
      id: "A11Y-03",
      title: "Declared primary button colors meet WCAG AA text contrast",
      status:
        primaryContrast === null
          ? "NOT_VERIFIED"
          : hasAccessiblePrimary
            ? "PARTIAL"
            : "FAIL",
      evidence: hasAccessiblePrimary
        ? `Static primary classes use #${primaryColor} with white text (${primaryContrast.toFixed(2)}:1); runtime overrides and other variants were not measured.`
        : primaryContrast === null
          ? "Could not identify a literal primary button foreground/background color pair."
          : `Declared primary color contrast is ${primaryContrast.toFixed(2)}:1, below 4.5:1.`,
      filePaths: ["src/components/ui/Button.tsx"],
    });

    // 4. Reduced motion support
    const globalsCss = readRepoFile(ctx.rootDir, "src/app/globals.css");
    const motionReveal = readRepoFile(ctx.rootDir, "src/components/ui/MotionReveal.tsx");
    const hasReducedMotion =
      globalsCss.includes("prefers-reduced-motion: reduce") &&
      motionReveal.includes("useReducedMotion");
    checks.push({
      id: "A11Y-04",
      title: "Respects prefers-reduced-motion for animations",
      status: hasReducedMotion ? "PARTIAL" : "FAIL",
      evidence: hasReducedMotion
        ? "Reduced-motion CSS and MotionReveal hook are present; runtime behavior was not exercised."
        : "Expected both a reduce media query and MotionReveal reduced-motion handling.",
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
      status: hasAxeScans ? "PARTIAL" : "FAIL",
      evidence: hasAxeScans
        ? "AxeBuilder test calls are present; the scans were not run by this audit."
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
      status: hasAuthenticatedAxeScans ? "NOT_VERIFIED" : "PARTIAL",
      evidence: hasAuthenticatedAxeScans
        ? "Static test-source references exist for dashboard, profile, and report routes; authenticated axe scans were not run by this audit."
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
