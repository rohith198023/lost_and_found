import type { AuditMode, ParameterReport } from "./types";

export interface RemediationProposal {
  findingId: string;
  action: string;
  reason: string;
}

/**
 * Conservative remediation planner:
 * - MODE A (AUDIT_ONLY): never modifies any files; returns no proposals.
 * - MODE B (AUDIT_AND_PLAN): records proposals for developer review and never edits files.
 */
export function buildRemediationPlan(
  mode: AuditMode,
  reports: ParameterReport[]
): RemediationProposal[] {
  if (mode === "AUDIT_ONLY") {
    return [];
  }

  const proposals: RemediationProposal[] = [];
  for (const report of reports) {
    for (const finding of report.findings) {
      if (finding.status !== "OPEN") continue;
      proposals.push({
        findingId: finding.findingId,
        action: finding.recommendedFix,
        reason:
          "Proposal only; this mode does not modify source files and requires developer review.",
      });
    }
  }
  return proposals;
}
