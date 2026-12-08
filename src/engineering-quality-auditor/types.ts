export type ParameterKey =
  | "code-quality"
  | "security"
  | "efficiency"
  | "testing"
  | "accessibility"
  | "problem-alignment"
  | "google-services";

export type CheckStatus =
  | "PASS"
  | "PARTIAL"
  | "FAIL"
  | "NOT_VERIFIED"
  | "BLOCKED"
  | "NOT_APPLICABLE";

export type Severity =
  | "CRITICAL"
  | "HIGH"
  | "MEDIUM"
  | "LOW"
  | "INFORMATIONAL";

export type AuditMode = "AUDIT_ONLY" | "AUDIT_AND_REMEDIATE";

export interface RequirementCheck {
  id: string;
  title: string;
  status: CheckStatus;
  evidence: string;
  filePaths?: string[];
  notes?: string;
}

export interface AuditFinding {
  findingId: string;
  parameter: ParameterKey;
  severity: Severity;
  filePath: string;
  lineNumbers?: string;
  description: string;
  technicalImpact: string;
  verificationMethod: string;
  recommendedFix: string;
  status: "OPEN" | "REMEDIATED" | "ACCEPTED_RISK";
  verificationEvidence: string;
}

export interface ParameterReport {
  parameter: ParameterKey;
  displayName: string;
  targetScore: number;
  actualScore: number;
  scoringExplanation: string;
  checks: RequirementCheck[];
  findings: AuditFinding[];
  recommendedFixes: string[];
}

export interface RepoContext {
  rootDir: string;
  srcFiles: string[];
  testFiles: string[];
  docFiles: string[];
  apiRoutes: string[];
  pageRoutes: string[];
  packageJson: {
    name: string;
    version: string;
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
    devDependencies: Record<string, string>;
  };
  envExampleVars: string[];
  gitSha: string;
  gitBranch: string;
  nodeVersion: string;
}

export interface AuditExecutionOptions {
  mode: AuditMode;
  executeCommands: boolean;
  useAI: boolean;
  parameters?: ParameterKey[];
}

export interface FullAuditReport {
  agentName: "Engineering Quality Intelligence Agent";
  version: string;
  timestamp: string;
  mode: AuditMode;
  gitSha: string;
  gitBranch: string;
  nodeVersion: string;
  checksExecuted: string[];
  checksSkipped: string[];
  externalServicesUnavailable: string[];
  parameters: ParameterReport[];
  aiContextualNotes?: string;
}

export interface IParameterAnalyzer {
  readonly key: ParameterKey;
  readonly displayName: string;
  analyze(
    ctx: RepoContext,
    options: AuditExecutionOptions
  ): Promise<ParameterReport>;
}
