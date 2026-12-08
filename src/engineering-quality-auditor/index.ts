import { scanRepository } from "./repo-scanner";
import { CodeQualityAnalyzer } from "./analyzers/CodeQualityAnalyzer";
import { SecurityAnalyzer } from "./analyzers/SecurityAnalyzer";
import { EfficiencyAnalyzer } from "./analyzers/EfficiencyAnalyzer";
import { TestingAnalyzer } from "./analyzers/TestingAnalyzer";
import { AccessibilityAnalyzer } from "./analyzers/AccessibilityAnalyzer";
import { ProblemAlignmentAnalyzer } from "./analyzers/ProblemAlignmentAnalyzer";
import { GoogleServicesAnalyzer } from "./analyzers/GoogleServicesAnalyzer";
import { generateContextualAIReview } from "./ai-reviewer";
import { buildRemediationPlan, type RemediationProposal } from "./remediator";
import { writeAuditArtifacts } from "./report-generator";
import type {
  AuditExecutionOptions,
  FullAuditReport,
  IParameterAnalyzer,
  ParameterKey,
} from "./types";

export class EngineeringQualityAgent {
  private readonly analyzers: IParameterAnalyzer[];

  constructor() {
    this.analyzers = [
      new CodeQualityAnalyzer(),
      new SecurityAnalyzer(),
      new EfficiencyAnalyzer(),
      new TestingAnalyzer(),
      new AccessibilityAnalyzer(),
      new ProblemAlignmentAnalyzer(),
      new GoogleServicesAnalyzer(),
    ];
  }

  public async runAudit(
    rootDir: string,
    options: AuditExecutionOptions
  ): Promise<{
    report: FullAuditReport;
    remediationProposals: RemediationProposal[];
    artifacts: {
      jsonPath: string;
      mdPath: string;
      historyJsonPath: string;
      historyMdPath: string;
    };
  }> {
    const ctx = scanRepository(rootDir);
    const selected = options.parameters?.length
      ? this.analyzers.filter((a) => options.parameters!.includes(a.key))
      : this.analyzers;

    const parameters = [];
    for (const analyzer of selected) {
      parameters.push(await analyzer.analyze(ctx, options));
    }

    const selectedKeys = new Set(selected.map((analyzer) => analyzer.key));
    const commandGroups: Array<{ key: ParameterKey; commands: string[] }> = [
      { key: "code-quality", commands: ["npx tsc --noEmit", "npm run lint"] },
      { key: "security", commands: ["npm audit --omit=dev"] },
      {
        key: "testing",
        commands: ["npm test", "npm run test:coverage"],
      },
    ];
    const checksExecuted = ["static-analyzers"];
    const checksSkipped = ["production-build", "playwright-e2e (npm run test:e2e)"];
    for (const group of commandGroups) {
      if (options.executeCommands && selectedKeys.has(group.key)) {
        checksExecuted.push(...group.commands);
      } else {
        checksSkipped.push(...group.commands);
      }
    }

    const externalUnavailable: string[] = [];
    if (!process.env.GEMINI_API_KEY?.trim()) externalUnavailable.push("GEMINI_API_KEY");
    if (!process.env.RESEND_API_KEY?.trim()) externalUnavailable.push("RESEND_API_KEY");
    if (!process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim()) {
      externalUnavailable.push("GOOGLE_MAPS_SERVER_API_KEY");
    }
    if (!process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()) {
      externalUnavailable.push("NEXT_PUBLIC_GOOGLE_MAPS_API_KEY");
    }

    const aiContextualNotes = await generateContextualAIReview(
      parameters,
      options.useAI
    );

    const report: FullAuditReport = {
      agentName: "Engineering Quality Intelligence Agent",
      version: "1.0.0",
      timestamp: new Date().toISOString(),
      mode: options.mode,
      gitSha: ctx.gitSha,
      gitBranch: ctx.gitBranch,
      nodeVersion: ctx.nodeVersion,
      checksExecuted,
      checksSkipped,
      externalServicesUnavailable: externalUnavailable,
      parameters,
      aiContextualNotes,
    };

    const remediationProposals = buildRemediationPlan(options.mode, parameters);
    const artifacts = writeAuditArtifacts(rootDir, report, remediationProposals);

    return { report, remediationProposals, artifacts };
  }
}

export type { ParameterKey };
