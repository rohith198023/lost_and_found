import type { AuditMode, ParameterReport } from "./types";

export interface RemediationAction {
  findingId: string;
  action: string;
  applied: boolean;
  reason: string;
}

/**
 * Safe Remediation Engine:
 * - MODE A (AUDIT_ONLY): never modifies any files; returns empty actions.
 * - MODE B (AUDIT_AND_REMEDIATE): only proposes/records safe non-destructive actions.
 *   Never deletes migrations, never modifies production secrets, never weakens tests or auth.
 */
export function runSafeRemediation(
  mode: AuditMode,
  reports: ParameterReport[]
): RemediationAction[] {
  if (mode === "AUDIT_ONLY") {
    return [];
  }

  const actions: RemediationAction[] = [];
  for (const report of reports) {
    for (const finding of report.findings) {
      if (finding.status !== "OPEN") continue;
      actions.push({
        findingId: finding.findingId,
        action: finding.recommendedFix,
        applied: false,
        reason:
          "Requires explicit developer review (architectural/dependency/policy change).",
      });
    }
  }
  return actions;
}
