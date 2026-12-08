import { describe, expect, it } from "vitest";
import { AccessibilityAnalyzer } from "@/engineering-quality-auditor/analyzers/AccessibilityAnalyzer";
import { CodeQualityAnalyzer } from "@/engineering-quality-auditor/analyzers/CodeQualityAnalyzer";
import { ProblemAlignmentAnalyzer } from "@/engineering-quality-auditor/analyzers/ProblemAlignmentAnalyzer";
import { TestingAnalyzer } from "@/engineering-quality-auditor/analyzers/TestingAnalyzer";
import { scanRepository } from "@/engineering-quality-auditor/repo-scanner";

const context = scanRepository(process.cwd());
const options = {
  mode: "AUDIT_ONLY" as const,
  executeCommands: false,
  useAI: false,
};

describe("Auditor evidence boundaries", () => {
  it("does not claim source presence proves completed requirement workflows", async () => {
    const alignment = await new ProblemAlignmentAnalyzer().analyze(
      context
    );

    expect(alignment.checks.every((check) => check.status === "PARTIAL")).toBe(
      true
    );
  });

  it("does not claim test files prove executed E2E coverage", async () => {
    const testing = await new TestingAnalyzer().analyze(context, options);

    expect(testing.checks.find((check) => check.id === "TST-03")?.status).toBe(
      "NOT_VERIFIED"
    );
    expect(testing.checks.find((check) => check.id === "TST-05")?.status).toBe(
      "NOT_VERIFIED"
    );
  });

  it("does not classify unreferenced routes or unexecuted axe scans as verified", async () => {
    const codeQuality = await new CodeQualityAnalyzer().analyze(
      context,
      options
    );
    const accessibility = await new AccessibilityAnalyzer().analyze(
      context
    );

    expect(codeQuality.checks.find((check) => check.id === "CQ-07")?.status).toBe(
      "NOT_VERIFIED"
    );
    expect(accessibility.checks.find((check) => check.id === "A11Y-05")?.status).toBe(
      "PARTIAL"
    );
    expect(accessibility.checks.find((check) => check.id === "A11Y-06")?.status).toBe(
      "NOT_VERIFIED"
    );
  });
});
