import { EngineeringQualityAgent, type ParameterKey } from "./index";
import { validateDocumentation } from "./doc-validator";
import type { AuditMode } from "./types";

const PARAMETER_KEYS = [
  "code-quality",
  "security",
  "efficiency",
  "testing",
  "accessibility",
  "problem-alignment",
  "google-services",
] as const satisfies readonly ParameterKey[];

function isParameterKey(value: string): value is ParameterKey {
  return PARAMETER_KEYS.some((key) => key === value);
}

async function main() {
  const args = process.argv.slice(2);
  const rootDir = process.cwd();

  if (args.includes("--validate-docs")) {
    const res = validateDocumentation(rootDir);
    console.log(
      `[DocValidator] Checked ${res.filesChecked} markdown files. Broken links: ${res.brokenLinks.length}, Unclosed Mermaid: ${res.unclosedMermaid.length}, Secret patterns: ${res.leakedSecrets.length}`
    );
    if (!res.ok) {
      if (res.brokenLinks.length) console.error("Broken links:", res.brokenLinks);
      if (res.unclosedMermaid.length) console.error("Unclosed Mermaid:", res.unclosedMermaid);
      if (res.leakedSecrets.length) console.error("Secret patterns:", res.leakedSecrets);
      process.exit(1);
    }
    return;
  }

  const paramFlag = args.find((a) => a.startsWith("--param="));
  const rawParam = paramFlag?.slice("--param=".length);
  if (rawParam && !isParameterKey(rawParam)) {
    throw new Error(
      `Unknown audit parameter "${rawParam}". Valid values: ${PARAMETER_KEYS.join(", ")}.`
    );
  }
  const param: ParameterKey | undefined = rawParam
    ? PARAMETER_KEYS.find((key) => key === rawParam)
    : undefined;
  const legacyPlanFlag = args.includes("--remediate");
  if (legacyPlanFlag) {
    console.warn(
      "--remediate is deprecated: it only creates a review plan. Use --plan."
    );
  }
  const mode: AuditMode =
    args.includes("--plan") || legacyPlanFlag
      ? "AUDIT_AND_PLAN"
    : "AUDIT_ONLY";
  const executeCommands = !args.includes("--no-exec");
  const useAI = args.includes("--ai");

  const agent = new EngineeringQualityAgent();
  const { report, artifacts } = await agent.runAudit(rootDir, {
    mode,
    executeCommands,
    useAI,
    parameters: param ? [param] : undefined,
  });

  console.log(`\n=== ${report.agentName} (${report.mode}) ===`);
  console.log(`Git: ${report.gitBranch} @ ${report.gitSha} | ${report.timestamp}`);
  for (const p of report.parameters) {
    console.log(`- ${p.displayName}: ${p.actualScore.toFixed(1)}/10 (${p.scoringExplanation})`);
  }
  console.log(
    `\nReports written to:\n  - ${artifacts.mdPath}\n  - ${artifacts.jsonPath}\n` +
      `History retained at:\n  - ${artifacts.historyMdPath}\n  - ${artifacts.historyJsonPath}\n`
  );
}

main().catch((err) => {
  console.error("Auditor failed:", err);
  process.exit(1);
});
