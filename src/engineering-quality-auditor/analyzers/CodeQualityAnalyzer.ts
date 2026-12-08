import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import { runSafeCommand } from "../exec-helper";
import type {
  AuditExecutionOptions,
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

export class CodeQualityAnalyzer implements IParameterAnalyzer {
  public readonly key = "code-quality" as const;
  public readonly displayName = "Code Quality & SOLID Architecture";

  public async analyze(
    ctx: RepoContext,
    options: AuditExecutionOptions
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    // 1. TypeScript strict mode
    const tsconfigRaw = readRepoFile(ctx.rootDir, "tsconfig.json");
    const strictEnabled = /"strict"\s*:\s*true/.test(tsconfigRaw);
    checks.push({
      id: "CQ-01",
      title: "TypeScript strict mode enabled",
      status: strictEnabled ? "PASS" : "FAIL",
      evidence: strictEnabled
        ? "tsconfig.json enables strict: true"
        : "strict: true missing in tsconfig.json",
      filePaths: ["tsconfig.json"],
    });

    // 2. TypeScript compilation
    if (options.executeCommands) {
      const tsc = runSafeCommand("npx tsc --noEmit", ctx.rootDir, 90_000);
      checks.push({
        id: "CQ-02",
        title: "TypeScript type-check passes cleanly",
        status: tsc.ok ? "PASS" : "FAIL",
        evidence: tsc.ok
          ? "npx tsc --noEmit exited with code 0"
          : `tsc failed: ${(tsc.stdout || tsc.stderr).slice(0, 300)}`,
      });
      if (!tsc.ok) {
        findings.push({
          findingId: "CQ-F01",
          parameter: "code-quality",
          severity: "HIGH",
          filePath: "tsconfig.json",
          description: "TypeScript compiler reported type errors.",
          technicalImpact: "Type safety guarantees are compromised.",
          verificationMethod: "npx tsc --noEmit",
          recommendedFix: "Resolve reported TypeScript errors.",
          status: "OPEN",
          verificationEvidence: tsc.stdout.slice(0, 300),
        });
      }
    } else {
      checks.push({
        id: "CQ-02",
        title: "TypeScript type-check passes cleanly",
        status: "NOT_VERIFIED",
        evidence: "Command execution disabled (--no-exec).",
      });
    }

    // 3. ESLint check
    if (options.executeCommands) {
      const lint = runSafeCommand("npm run lint", ctx.rootDir, 90_000);
      checks.push({
        id: "CQ-03",
        title: "ESLint passes with zero errors",
        status: lint.ok ? "PASS" : "FAIL",
        evidence: lint.ok
          ? "npm run lint exited with code 0"
          : `ESLint failed: ${(lint.stdout || lint.stderr).slice(0, 300)}`,
      });
    } else {
      checks.push({
        id: "CQ-03",
        title: "ESLint passes with zero errors",
        status: "NOT_VERIFIED",
        evidence: "Command execution disabled (--no-exec).",
      });
    }

    // 4. Unsafe `any` usage scan in src/
    const appFiles = ctx.srcFiles.filter(
      (f) =>
        (f.endsWith(".ts") || f.endsWith(".tsx")) &&
        !f.startsWith("src/engineering-quality-auditor/")
    );
    const anyHits: string[] = [];
    const oversizedFiles: Array<{ file: string; lines: number }> = [];

    for (const file of appFiles) {
      const content = readRepoFile(ctx.rootDir, file);
      const lines = content.split(/\r?\n/);
      if (lines.length > 500) {
        oversizedFiles.push({ file, lines: lines.length });
      }
      lines.forEach((line, idx) => {
        if (/:\s*any\b|\bas\s+any\b/.test(line)) {
          anyHits.push(`${file}:${idx + 1}`);
        }
      });
    }

    checks.push({
      id: "CQ-04",
      title: "Zero unsafe TypeScript `any` casts in application source",
      status: anyHits.length === 0 ? "PASS" : "PARTIAL",
      evidence:
        anyHits.length === 0
          ? `Scanned ${appFiles.length} TS/TSX files: 0 explicit \`any\` usages.`
          : `Found ${anyHits.length} explicit \`any\` usages: ${anyHits.slice(0, 5).join(", ")}`,
    });

    // 5. SOLID & Separation of Concerns (DI interfaces + modular services + oversized file check)
    const hasAiInterface = ctx.srcFiles.includes(
      "src/server/integrations/ai-provider.interface.ts"
    );
    const hasModularServices =
      ctx.srcFiles.some((f) => f.startsWith("src/server/modules/matching/")) &&
      ctx.srcFiles.some((f) => f.startsWith("src/server/modules/verification/")) &&
      ctx.srcFiles.some((f) => f.startsWith("src/server/modules/recovery/"));

    checks.push({
      id: "CQ-05",
      title: "Layered architecture & Dependency Inversion interfaces",
      status:
        hasAiInterface && hasModularServices && oversizedFiles.length <= 2
          ? "PASS"
          : hasAiInterface && hasModularServices
            ? "PARTIAL"
            : "FAIL",
      evidence: `AI interface=${hasAiInterface}, modular domain services=${hasModularServices}, files >500 LOC=${oversizedFiles.length} (${oversizedFiles.map((o) => `${o.file}:${o.lines}`).join(", ") || "none"}).`,
      filePaths: [
        "src/server/integrations/ai-provider.interface.ts",
        "src/server/integrations/maps-provider.ts",
      ],
    });

    if (oversizedFiles.length > 0) {
      for (const o of oversizedFiles) {
        findings.push({
          findingId: `CQ-OVERSIZE-${o.file}`,
          parameter: "code-quality",
          severity: "LOW",
          filePath: o.file,
          description: `File has ${o.lines} lines (>500 LOC threshold).`,
          technicalImpact: "Larger components/pages are harder to review and test in isolation.",
          verificationMethod: "Line count scan in CodeQualityAnalyzer",
          recommendedFix: "Extract sub-components or helper modules.",
          status: "OPEN",
          verificationEvidence: `${o.file}: ${o.lines} lines`,
        });
      }
    }

    // 6. Consistent API error handling via withApiHandler
    const routesWithoutWrapper: string[] = [];
    for (const route of ctx.apiRoutes) {
      const content = readRepoFile(ctx.rootDir, route);
      if (!content.includes("withApiHandler")) {
        routesWithoutWrapper.push(route);
      }
    }
    checks.push({
      id: "CQ-06",
      title: "All API routes use centralized withApiHandler middleware",
      status: routesWithoutWrapper.length === 0 ? "PASS" : "PARTIAL",
      evidence:
        routesWithoutWrapper.length === 0
          ? `All ${ctx.apiRoutes.length} API routes use withApiHandler.`
          : `${routesWithoutWrapper.length} routes missing withApiHandler: ${routesWithoutWrapper.join(", ")}`,
    });

    // 7. Dead code check (legacy Google OAuth routes when feature was removed)
    const legacyGoogleAuthRoutes = ctx.apiRoutes.filter((r) =>
      r.includes("/api/v1/auth/google")
    );
    checks.push({
      id: "CQ-07",
      title: "No unreferenced legacy route handlers",
      status: legacyGoogleAuthRoutes.length === 0 ? "PASS" : "PARTIAL",
      evidence:
        legacyGoogleAuthRoutes.length === 0
          ? "No legacy unreferenced API routes detected."
          : `Legacy Google OAuth routes still present: ${legacyGoogleAuthRoutes.join(", ")}`,
      filePaths: legacyGoogleAuthRoutes,
    });
    if (legacyGoogleAuthRoutes.length > 0) {
      findings.push({
        findingId: "CQ-DEAD-OAUTH",
        parameter: "code-quality",
        severity: "LOW",
        filePath: legacyGoogleAuthRoutes[0],
        description:
          "Legacy Google OAuth routes remain in repository after Google OAuth was intentionally removed from the UI.",
        technicalImpact: "Increases maintenance surface and causes confusion during audits.",
        verificationMethod: "API route discovery scan",
        recommendedFix:
          "Remove legacy /api/v1/auth/google routes and unused OAuth helpers if Google OAuth will not be re-enabled.",
        status: "OPEN",
        verificationEvidence: legacyGoogleAuthRoutes.join(", "),
      });
    }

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
