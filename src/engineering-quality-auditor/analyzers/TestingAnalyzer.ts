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

export class TestingAnalyzer implements IParameterAnalyzer {
  public readonly key = "testing" as const;
  public readonly displayName = "Automated Testing & Coverage";

  public async analyze(
    ctx: RepoContext,
    options: AuditExecutionOptions
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    const unitFiles = ctx.testFiles.filter((f) => f.startsWith("tests/unit/"));
    const integrationFiles = ctx.testFiles.filter((f) =>
      f.startsWith("tests/integration/")
    );
    const e2eFiles = ctx.testFiles.filter((f) => f.startsWith("tests/e2e/"));

    checks.push({
      id: "TST-01",
      title: "Unit test suites cover matching engine, security, and validation",
      status: unitFiles.length >= 3 ? "PASS" : "PARTIAL",
      evidence: `Unit test files (${unitFiles.length}): ${unitFiles.join(", ")}`,
      filePaths: unitFiles,
    });

    // Check if integration tests are skipped by default
    const lifecycleContent = readRepoFile(
      ctx.rootDir,
      "tests/integration/lifecycle.test.ts"
    );
    const integrationSkipped =
      lifecycleContent.includes("describe.skipIf") ||
      lifecycleContent.includes(".skip(");

    checks.push({
      id: "TST-02",
      title: "Integration test suite runs without skipped tests",
      status: integrationFiles.length === 0 ? "FAIL" : integrationSkipped ? "PARTIAL" : "PASS",
      evidence: integrationSkipped
        ? "tests/integration/lifecycle.test.ts is skipped unless RUN_LIVE_INTEGRATION=true."
        : `Integration tests active: ${integrationFiles.join(", ")}`,
      filePaths: integrationFiles,
    });

    if (integrationSkipped) {
      findings.push({
        findingId: "TST-INT-SKIPPED",
        parameter: "testing",
        severity: "MEDIUM",
        filePath: "tests/integration/lifecycle.test.ts",
        description:
          "Integration tests are gated behind RUN_INTEGRATION_TESTS=true and skipped during default `npm test`.",
        technicalImpact: "DB integration tests do not run in default unit test invocation.",
        verificationMethod: "Inspection of lifecycle.test.ts and Vitest output",
        recommendedFix:
          "Run `RUN_INTEGRATION_TESTS=true npm test` in CI/staging against a dedicated test database.",
        status: "OPEN",
        verificationEvidence: "describe.skipIf(!runIntegration)",
      });
    }

    checks.push({
      id: "TST-03",
      title: "End-to-End Playwright suites cover full Lost & Found lifecycle",
      status: e2eFiles.length >= 2 ? "PASS" : "PARTIAL",
      evidence: `E2E test files (${e2eFiles.length}): ${e2eFiles.join(", ")}`,
      filePaths: e2eFiles,
    });

    if (options.executeCommands) {
      const vitest = runSafeCommand("npm test", ctx.rootDir, 60_000);
      checks.push({
        id: "TST-04",
        title: "Vitest unit suite passes on execution",
        status: vitest.ok ? "PASS" : "FAIL",
        evidence: vitest.ok
          ? "npm test exited with code 0 (unit tests passed)."
          : `npm test failed: ${(vitest.stdout || vitest.stderr).slice(0, 300)}`,
      });
    } else {
      checks.push({
        id: "TST-04",
        title: "Vitest unit suite passes on execution",
        status: "NOT_VERIFIED",
        evidence: "Command execution disabled (--no-exec).",
      });
    }

    // Coverage script check
    const hasCoverageScript = Boolean(ctx.packageJson.scripts["test:coverage"]);
    checks.push({
      id: "TST-05",
      title: "Code coverage reporting configured",
      status: hasCoverageScript ? "PASS" : "PARTIAL",
      evidence: hasCoverageScript
        ? "test:coverage script configured in package.json."
        : "No dedicated test:coverage script in package.json.",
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
