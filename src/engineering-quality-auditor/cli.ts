import { EngineeringQualityAgent, type ParameterKey } from "./index";
import { validateDocumentation } from "./doc-validator";
import type { AuditMode } from "./types";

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
  const param = paramFlag ? (paramFlag.split("=")[1] as ParameterKey) : undefined;
  const mode: AuditMode = args.includes("--remediate")
    ? "AUDIT_AND_REMEDIATE"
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
  console.log(`\nReports written to:\n  - ${artifacts.mdPath}\n  - ${artifacts.jsonPath}\n`);
}

main().catch((err) => {
  console.error("Auditor failed:", err);
  process.exit(1);
});
