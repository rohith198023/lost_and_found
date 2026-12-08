import fs from "node:fs";
import path from "node:path";
import type { FullAuditReport } from "./types";
import type { RemediationProposal } from "./remediator";

export function formatScorecardMarkdown(
  report: FullAuditReport,
  proposals: RemediationProposal[]
): string {
  const lines: string[] = [];
  lines.push("# Engineering Quality Intelligence Agent — Final Scorecard");
  lines.push("");
  lines.push(`- **Agent**: ${report.agentName} v${report.version}`);
  lines.push(`- **Timestamp**: ${report.timestamp}`);
  lines.push(`- **Mode**: ${report.mode}`);
  lines.push(`- **Git Branch / SHA**: \`${report.gitBranch}\` @ \`${report.gitSha}\``);
  lines.push(`- **Node.js**: ${report.nodeVersion}`);
  lines.push(`- **Checks Executed**: ${report.checksExecuted.join(", ") || "none"}`);
  lines.push(`- **Checks Skipped**: ${report.checksSkipped.join(", ") || "none"}`);
  lines.push(
    `- **External Services Unavailable**: ${report.externalServicesUnavailable.join(", ") || "none"}`
  );
  lines.push("");
  lines.push("## Seven-Parameter Scorecard");
  lines.push("");
  lines.push("| Parameter | Target | Actual | Scoring Basis |");
  lines.push("| --- | :---: | :---: | --- |");
  for (const p of report.parameters) {
    lines.push(
      `| ${p.displayName} | ${p.targetScore}/10 | **${p.actualScore.toFixed(1)}/10** | ${p.scoringExplanation} |`
    );
  }
  lines.push("");

  for (const p of report.parameters) {
    lines.push(`## ${p.displayName}`);
    lines.push("");
    lines.push(`- **PARAMETER**: ${p.displayName}`);
    lines.push(`- **TARGET SCORE**: ${p.targetScore}/10`);
    lines.push(`- **ACTUAL SCORE**: ${p.actualScore.toFixed(1)}/10`);
    lines.push(`- **SCORING METHODOLOGY**: ${p.scoringExplanation}`);
    lines.push("");

    const passed = p.checks.filter((c) => c.status === "PASS");
    const partial = p.checks.filter((c) => c.status === "PARTIAL");
    const failed = p.checks.filter((c) => c.status === "FAIL");
    const unverified = p.checks.filter(
      (c) => c.status === "NOT_VERIFIED" || c.status === "BLOCKED"
    );

    lines.push(`- **VERIFIED REQUIREMENTS (${passed.length})**:`);
    for (const c of passed) lines.push(`  - [${c.id}] ${c.title} — ${c.evidence}`);

    lines.push(`- **PARTIALLY SATISFIED REQUIREMENTS (${partial.length})**:`);
    if (partial.length === 0) lines.push("  - None");
    for (const c of partial) lines.push(`  - [${c.id}] ${c.title} — ${c.evidence}`);

    lines.push(`- **FAILED REQUIREMENTS (${failed.length})**:`);
    if (failed.length === 0) lines.push("  - None");
    for (const c of failed) lines.push(`  - [${c.id}] ${c.title} — ${c.evidence}`);

    lines.push(`- **UNVERIFIED / BLOCKED REQUIREMENTS (${unverified.length})**:`);
    if (unverified.length === 0) lines.push("  - None");
    for (const c of unverified) lines.push(`  - [${c.id}] ${c.title} — ${c.evidence}`);

    lines.push(`- **REMAINING ISSUES / FINDINGS (${p.findings.length})**:`);
    if (p.findings.length === 0) lines.push("  - None");
    for (const f of p.findings) {
      lines.push(
        `  - **${f.findingId}** [${f.severity}] (${f.status}) \`${f.filePath}\`: ${f.description} -> *Fix*: ${f.recommendedFix}`
      );
    }
    lines.push("");
  }

  if (proposals.length > 0) {
    lines.push("## Proposed Remediation Plan (not applied)");
    lines.push("");
    for (const r of proposals) {
      lines.push(
        `- **${r.findingId}**: ${r.action} — *${r.reason}*`
      );
    }
    lines.push("");
  }

  if (report.aiContextualNotes) {
    lines.push("## AI Contextual Architecture Notes");
    lines.push("");
    lines.push(report.aiContextualNotes);
    lines.push("");
  }

  return lines.join("\n");
}

export function writeAuditArtifacts(
  rootDir: string,
  report: FullAuditReport,
  proposals: RemediationProposal[]
): {
  jsonPath: string;
  mdPath: string;
  historyJsonPath: string;
  historyMdPath: string;
} {
  const outDir = path.join(rootDir, "audit-reports");
  const historyDir = path.join(outDir, "history");
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(historyDir, { recursive: true });

  const jsonPath = path.join(outDir, "latest-audit.json");
  const mdPath = path.join(outDir, "latest-scorecard.md");
  const runId = `${report.timestamp}-${report.gitSha}`.replace(
    /[^0-9A-Za-z-]/g,
    "-"
  );
  const historyJsonPath = path.join(historyDir, `${runId}-audit.json`);
  const historyMdPath = path.join(historyDir, `${runId}-scorecard.md`);
  const jsonContent = JSON.stringify(
    { report, remediationProposals: proposals },
    null,
    2
  );
  const markdownContent = formatScorecardMarkdown(report, proposals);

  fs.writeFileSync(historyJsonPath, jsonContent, "utf8");
  fs.writeFileSync(historyMdPath, markdownContent, "utf8");
  fs.writeFileSync(jsonPath, jsonContent, "utf8");
  fs.writeFileSync(mdPath, markdownContent, "utf8");

  return { jsonPath, mdPath, historyJsonPath, historyMdPath };
}
