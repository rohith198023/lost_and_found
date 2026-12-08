import { scanRepository } from "./repo-scanner";
import { CodeQualityAnalyzer } from "./analyzers/CodeQualityAnalyzer";
import { SecurityAnalyzer } from "./analyzers/SecurityAnalyzer";
import { EfficiencyAnalyzer } from "./analyzers/EfficiencyAnalyzer";
import { TestingAnalyzer } from "./analyzers/TestingAnalyzer";
import { AccessibilityAnalyzer } from "./analyzers/AccessibilityAnalyzer";
import { ProblemAlignmentAnalyzer } from "./analyzers/ProblemAlignmentAnalyzer";
import { GoogleServicesAnalyzer } from "./analyzers/GoogleServicesAnalyzer";
import { generateContextualAIReview } from "./ai-reviewer";
import { runSafeRemediation, type RemediationAction } from "./remediator";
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
    remediations: RemediationAction[];
    artifacts: { jsonPath: string; mdPath: string };
  }> {
    const ctx = scanRepository(rootDir);
    const selected = options.parameters?.length
      ? this.analyzers.filter((a) => options.parameters!.includes(a.key))
      : this.analyzers;

    const parameters = [];
    for (const analyzer of selected) {
      parameters.push(await analyzer.analyze(ctx, options));
    }

    const checksExecuted = options.executeCommands
      ? ["tsc --noEmit", "eslint", "npm test", "npm audit --omit=dev", "static-analyzers"]
      : ["static-analyzers"];
    const checksSkipped = options.executeCommands
      ? ["playwright-e2e (run separately via npm run test:e2e)"]
      : ["tsc --noEmit", "eslint", "npm test", "npm audit --omit=dev", "playwright-e2e"];

    const externalUnavailable: string[] = [];
    if (!process.env.GEMINI_API_KEY?.trim()) externalUnavailable.push("GEMINI_API_KEY");
    if (!process.env.RESEND_API_KEY?.trim()) externalUnavailable.push("RESEND_API_KEY");
    if (!process.env.GOOGLE_CLIENT_ID?.trim()) externalUnavailable.push("GOOGLE_OAUTH (intentionally disabled)");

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

    const remediations = runSafeRemediation(options.mode, parameters);
    const artifacts = writeAuditArtifacts(rootDir, report, remediations);

    return { report, remediations, artifacts };
  }
}

export type { ParameterKey };
