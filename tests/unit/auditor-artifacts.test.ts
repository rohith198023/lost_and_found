import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { writeAuditArtifacts } from "@/engineering-quality-auditor/report-generator";
import { buildRemediationPlan } from "@/engineering-quality-auditor/remediator";
import type { FullAuditReport, ParameterReport } from "@/engineering-quality-auditor/types";

const temporaryDirectories: string[] = [];

function createReport(timestamp: string): FullAuditReport {
  return {
    agentName: "Engineering Quality Intelligence Agent",
    version: "1.0.0",
    timestamp,
    mode: "AUDIT_ONLY",
    gitSha: "abc1234",
    gitBranch: "main",
    nodeVersion: "test",
    checksExecuted: [],
    checksSkipped: [],
    externalServicesUnavailable: [],
    parameters: [],
  };
}

describe("Audit report artifacts", () => {
  afterEach(() => {
    for (const directory of temporaryDirectories.splice(0)) {
      fs.rmSync(directory, { recursive: true, force: true });
    }
  });

  it("retains timestamped reports while updating the latest report", () => {
    const rootDir = fs.mkdtempSync(path.join(os.tmpdir(), "audit-artifacts-"));
    temporaryDirectories.push(rootDir);

    const first = writeAuditArtifacts(
      rootDir,
      createReport("2026-12-08T10:00:00.000Z"),
      []
    );
    const second = writeAuditArtifacts(
      rootDir,
      createReport("2026-12-08T11:00:00.000Z"),
      []
    );

    expect(fs.existsSync(first.historyJsonPath)).toBe(true);
    expect(fs.existsSync(first.historyMdPath)).toBe(true);
    expect(fs.existsSync(second.historyJsonPath)).toBe(true);
    expect(fs.readFileSync(second.jsonPath, "utf8")).toContain(
      "2026-12-08T11:00:00.000Z"
    );
  });

  it("labels remediation output as proposals that are not applied", () => {
    const report: ParameterReport = {
      parameter: "security",
      displayName: "Application & AI Security",
      targetScore: 10,
      actualScore: 5,
      scoringExplanation: "test",
      checks: [],
      findings: [
        {
          findingId: "SEC-TEST",
          parameter: "security",
          severity: "LOW",
          filePath: "src/example.ts",
          description: "Test finding",
          technicalImpact: "Test impact",
          verificationMethod: "Test",
          recommendedFix: "Review this finding.",
          status: "OPEN",
          verificationEvidence: "Test evidence",
        },
      ],
      recommendedFixes: [],
    };

    const proposals = buildRemediationPlan("AUDIT_AND_PLAN", [report]);

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      findingId: "SEC-TEST",
      action: "Review this finding.",
    });
    expect(proposals[0]?.reason).toContain("does not modify source files");
    expect(proposals[0]).not.toHaveProperty("applied");
    expect(buildRemediationPlan("AUDIT_ONLY", [report])).toEqual([]);
  });
});
