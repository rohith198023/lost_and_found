import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import type {
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

const PROBLEM_REQUIREMENTS: Array<{
  id: string;
  title: string;
  files: string[];
  keywords: string[];
}> = [
  {
    id: "PA-01",
    title: "Lost item reporting (UI + API + DB)",
    files: [
      "src/app/(dashboard)/report/lost/page.tsx",
      "src/app/api/v1/items/lost/route.ts",
    ],
    keywords: ["LOST", "createItemReport"],
  },
  {
    id: "PA-02",
    title: "Found item reporting (UI + API + DB)",
    files: [
      "src/app/(dashboard)/report/found/page.tsx",
      "src/app/api/v1/items/found/route.ts",
    ],
    keywords: ["FOUND", "createItemReport"],
  },
  {
    id: "PA-03",
    title: "Image upload with validation & EXIF stripping",
    files: [
      "src/app/api/v1/images/route.ts",
      "src/app/api/v1/images/[storageKey]/route.ts",
    ],
    keywords: ["validateImageUpload", "saveOptimizedImage"],
  },
  {
    id: "PA-04",
    title: "AI Image understanding (Gemini Vision)",
    files: [
      "src/server/integrations/gemini-provider.ts",
      "src/server/modules/items/item.service.ts",
      "src/server/modules/items/item-enrichment.ts",
      "src/server/modules/items/item-view.ts",
    ],
    keywords: ["analyzeImage", "aiVisualSummary"],
  },
  {
    id: "PA-05",
    title: "AI Description & semantic embedding understanding",
    files: [
      "src/server/integrations/gemini-provider.ts",
      "src/server/modules/matching/matching.engine.ts",
    ],
    keywords: ["analyzeDescription", "generateEmbedding", "cosineSimilarity"],
  },
  {
    id: "PA-06",
    title: "Timestamp & Geographic matching",
    files: ["src/server/modules/matching/matching.engine.ts", "src/lib/utilities/geo.ts"],
    keywords: ["haversineDistanceKm", "computeTimeSimilarity"],
  },
  {
    id: "PA-07",
    title: "Autonomous AI candidate discovery & confidence explanations",
    files: [
      "src/server/modules/matching/matching.service.ts",
      "src/app/api/v1/matches/run/route.ts",
      "src/app/(dashboard)/matches/page.tsx",
    ],
    keywords: ["runMatchingForItem", "generateMatchExplanation"],
  },
  {
    id: "PA-08",
    title: "Agentic ownership verification questions & secure evaluation",
    files: [
      "src/server/modules/verification/verification.service.ts",
      "src/app/api/v1/verifications/route.ts",
      "src/app/(dashboard)/verifications/page.tsx",
    ],
    keywords: ["generateVerificationQuestions", "assessVerificationAnswers"],
  },
  {
    id: "PA-09",
    title: "In-app notifications for matches, verifications & recoveries",
    files: [
      "src/server/modules/notifications/notification.service.ts",
      "src/app/api/v1/notifications/route.ts",
      "src/app/(dashboard)/notifications/page.tsx",
    ],
    keywords: ["createNotification"],
  },
  {
    id: "PA-10",
    title: "Case-scoped private communication",
    files: [
      "src/server/modules/conversations/conversation.service.ts",
      "src/app/api/v1/conversations/[id]/messages/route.ts",
    ],
    keywords: ["postConversationMessage", "getConversationWithMessages"],
  },
  {
    id: "PA-11",
    title: "Recovery coordination, handover scheduling & dual-party confirmation",
    files: [
      "src/server/modules/recovery/recovery.service.ts",
      "src/app/api/v1/recoveries/[id]/schedule/route.ts",
      "src/app/api/v1/recoveries/[id]/confirm/route.ts",
      "src/app/(dashboard)/recoveries/[id]/page.tsx",
    ],
    keywords: ["scheduleHandover", "confirmHandover", "RECOVERY_COMPLETED"],
  },
  {
    id: "PA-12",
    title: "Recovery history & audit trail",
    files: [
      "src/app/(dashboard)/recoveries/page.tsx",
      "src/server/modules/audit/audit.service.ts",
    ],
    keywords: ["recordAuditLog"],
  },
];

export class ProblemAlignmentAnalyzer implements IParameterAnalyzer {
  public readonly key = "problem-alignment" as const;
  public readonly displayName = "Alignment with Problem Statement";

  public async analyze(
    ctx: RepoContext
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    for (const req of PROBLEM_REQUIREMENTS) {
      const missingFiles = req.files.filter(
        (f) => !ctx.srcFiles.includes(f)
      );
      const combined = req.files
        .map((f) => readRepoFile(ctx.rootDir, f))
        .join("\n");
      const missingKeywords = req.keywords.filter((k) => !combined.includes(k));

      const ok = missingFiles.length === 0 && missingKeywords.length === 0;
      checks.push({
        id: req.id,
        title: req.title,
        status: ok ? "PARTIAL" : "FAIL",
        evidence: ok
          ? `Static file and symbol indicators found; the end-to-end workflow was not executed. Files: ${req.files.join(", ")}. Symbols: ${req.keywords.join(", ")}.`
          : `Missing files: [${missingFiles.join(", ")}], missing symbols: [${missingKeywords.join(", ")}]`,
        filePaths: req.files,
      });

      if (!ok) {
        findings.push({
          findingId: `${req.id}-MISSING`,
          parameter: "problem-alignment",
          severity: "HIGH",
          filePath: req.files[0],
          description: `Requirement "${req.title}" is incomplete.`,
          technicalImpact: "Core Lost & Found workflow gap.",
          verificationMethod: "Source & route mapping verification",
          recommendedFix: "Implement missing files or symbols.",
          status: "OPEN",
          verificationEvidence: `Missing: ${missingFiles.join(", ")} ${missingKeywords.join(", ")}`,
        });
      }
    }

    const { score, explanation } = calculateParameterScore(checks);
    return {
      parameter: this.key,
      displayName: this.displayName,
      targetScore: 10,
      actualScore: score,
      scoringExplanation: explanation,
      checks,
      findings,
      recommendedFixes: findings.map((f) => `${f.findingId}: ${f.recommendedFix}`),
    };
  }
}
