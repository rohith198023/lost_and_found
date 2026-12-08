import fs from "node:fs";
import path from "node:path";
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

interface CoverageMetric {
  statements: { pct: number };
  branches: { pct: number };
  functions: { pct: number };
  lines: { pct: number };
}

interface CoverageSummary {
  total: CoverageMetric;
  [filePath: string]: CoverageMetric;
}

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
      title: "Unit test suites exist for core matching, security, and validation logic",
      status: unitFiles.length > 0 ? "PARTIAL" : "FAIL",
      evidence: `Static inventory only; ${unitFiles.length} unit test files found. Coverage and execution are reported separately.`,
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
          "Integration tests are gated behind RUN_LIVE_INTEGRATION=true and skipped during default `npm test`.",
        technicalImpact: "DB integration tests do not run in default unit test invocation.",
        verificationMethod: "Inspection of lifecycle.test.ts and Vitest output",
        recommendedFix:
          "Run `RUN_LIVE_INTEGRATION=true npm test` in CI/staging against a dedicated test database.",
        status: "OPEN",
        verificationEvidence: "describe.skipIf(!runIntegration)",
      });
    }

    checks.push({
      id: "TST-03",
      title: "End-to-End Playwright suites are executed against the application",
      status: e2eFiles.length > 0 ? "NOT_VERIFIED" : "FAIL",
      evidence:
        e2eFiles.length > 0
          ? `${e2eFiles.length} E2E test files exist, but this audit does not execute Playwright workflows.`
          : "No Playwright E2E test files found.",
      filePaths: e2eFiles,
    });

    if (options.executeCommands) {
      const vitest = runSafeCommand("npm test", ctx.rootDir, 60_000);
      const skippedTests = /\b[1-9]\d*\s+skipped\b/i.test(vitest.stdout);
      checks.push({
        id: "TST-04",
        title: "Vitest test suite passes without skipped tests",
        status: vitest.ok ? (skippedTests ? "PARTIAL" : "PASS") : "FAIL",
        evidence: vitest.ok
          ? skippedTests
            ? "npm test exited with code 0, but one or more tests were skipped."
            : "npm test exited with code 0 with no skipped tests."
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

    const coverageScript = ctx.packageJson.scripts["test:coverage"];
    const hasCoverageScript = Boolean(coverageScript);
    let coverageStatus: RequirementCheck["status"] = hasCoverageScript
      ? "NOT_VERIFIED"
      : "PARTIAL";
    let coverageEvidence = hasCoverageScript
      ? "Coverage script exists but has not been run."
      : "No dedicated test:coverage script in package.json.";

    if (options.executeCommands && hasCoverageScript) {
      const coverageRun = runSafeCommand("npm run test:coverage", ctx.rootDir, 120_000);
      const summaryPath = path.join(ctx.rootDir, "coverage", "coverage-summary.json");
      if (!fs.existsSync(summaryPath)) {
        coverageStatus = coverageRun.ok ? "NOT_VERIFIED" : "FAIL";
        coverageEvidence = `Coverage report was not generated. ${(coverageRun.stdout || coverageRun.stderr).slice(0, 300)}`;
      } else {
        try {
          const summary = JSON.parse(
            fs.readFileSync(summaryPath, "utf8")
          ) as CoverageSummary;
          const normalizedEntries = Object.entries(summary).map(
            ([filePath, metrics]) => [filePath.replace(/\\/g, "/"), metrics] as const
          );
          const matchView = normalizedEntries.find(([filePath]) =>
            filePath.endsWith("/src/server/modules/matching/match-view.ts")
          )?.[1];
          const notifications = normalizedEntries.find(([filePath]) =>
            filePath.endsWith(
              "/src/server/modules/notifications/notification.service.ts"
            )
          )?.[1];

          if (!matchView || !notifications) {
            coverageStatus = "NOT_VERIFIED";
            coverageEvidence =
              "Coverage summary is missing one or more security-sensitive module entries.";
          } else {
            const criticalThresholdsMet =
              matchView.statements.pct >= 100 &&
              matchView.branches.pct >= 100 &&
              matchView.functions.pct >= 100 &&
              matchView.lines.pct >= 100 &&
              notifications.statements.pct >= 75 &&
              notifications.branches.pct >= 50 &&
              notifications.functions.pct >= 100 &&
              notifications.lines.pct >= 75;
            coverageStatus = criticalThresholdsMet
              ? "PASS"
              : coverageRun.ok
                ? "PARTIAL"
                : "FAIL";
            coverageEvidence =
              `Overall coverage: statements=${summary.total.statements.pct}%, branches=${summary.total.branches.pct}%, functions=${summary.total.functions.pct}%, lines=${summary.total.lines.pct}%. ` +
              `match-view.ts=${matchView.statements.pct}% statements/${matchView.branches.pct}% branches; ` +
              `notification.service.ts=${notifications.statements.pct}% statements/${notifications.branches.pct}% branches. ` +
              `Critical-file thresholds met=${criticalThresholdsMet}; coverage command passed=${coverageRun.ok}.`;
          }
        } catch (error) {
          coverageStatus = "NOT_VERIFIED";
          coverageEvidence = `Could not read coverage summary: ${
            error instanceof Error ? error.message : String(error)
          }`;
        }
      }
    }

    checks.push({
      id: "TST-05",
      title: "Measured coverage meets thresholds for security-sensitive modules",
      status: coverageStatus,
      evidence: coverageEvidence,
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
