import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import type {
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

export class EfficiencyAnalyzer implements IParameterAnalyzer {
  public readonly key = "efficiency" as const;
  public readonly displayName = "Performance & Resource Efficiency";

  public async analyze(
    ctx: RepoContext
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    // 1. Prisma indexes
    const schema = readRepoFile(ctx.rootDir, "prisma/schema.prisma");
    const indexCount = (schema.match(/@@index\(/g) ?? []).length;
    checks.push({
      id: "EFF-01",
      title: "Database composite indexes defined on hot query paths",
      status: indexCount >= 12 ? "PARTIAL" : "FAIL",
      evidence: `Found ${indexCount} @@index(...) definitions; static count does not establish query-plan effectiveness.`,
      filePaths: ["prisma/schema.prisma"],
    });

    // 2. Bounded queries & pagination
    const matchingSvc = readRepoFile(
      ctx.rootDir,
      "src/server/modules/matching/matching.service.ts"
    );
    const paginationUtil = readRepoFile(ctx.rootDir, "src/lib/utilities/pagination.ts");
    const hasBoundedCandidates = matchingSvc.includes("take: 50");
    const hasPaginationHelper = paginationUtil.includes("parsePagination");
    checks.push({
      id: "EFF-02",
      title: "Bounded candidate pre-filtering & paginated list endpoints",
      status:
        hasBoundedCandidates && hasPaginationHelper ? "PARTIAL" : "FAIL",
      evidence: `Source indicators matching pre-filter take:50=${hasBoundedCandidates}, pagination helper=${hasPaginationHelper}; query performance was not measured.`,
      filePaths: [
        "src/server/modules/matching/matching.service.ts",
        "src/lib/utilities/pagination.ts",
      ],
    });

    // 3. Embedding reuse (persisted in DB)
    const persistsEmbeddings =
      schema.includes("embeddingJson") && matchingSvc.includes("parseEmbedding");
    checks.push({
      id: "EFF-03",
      title: "AI embeddings persisted and reused rather than recomputed per match",
      status: persistsEmbeddings ? "PARTIAL" : "FAIL",
      evidence: `Schema and parser indicators for embedding reuse=${persistsEmbeddings}; reuse behavior was not measured.`,
    });

    // 4. External API timeouts (Gemini + Geoapify)
    const gemini = readRepoFile(ctx.rootDir, "src/server/integrations/gemini-provider.ts");
    const maps = readRepoFile(ctx.rootDir, "src/server/integrations/maps-provider.ts");
    const hasGeminiTimeout = gemini.includes("withTimeout(");
    const hasMapsTimeout = maps.includes("AbortSignal.timeout(");
    checks.push({
      id: "EFF-04",
      title: "External AI & Geocoding API calls guarded by explicit timeouts",
      status: hasGeminiTimeout && hasMapsTimeout ? "PARTIAL" : "FAIL",
      evidence: `Source timeout indicators: gemini=${hasGeminiTimeout}, maps=${hasMapsTimeout}; timeout behavior was not exercised here.`,
      filePaths: [
        "src/server/integrations/gemini-provider.ts",
        "src/server/integrations/maps-provider.ts",
      ],
    });

    // 5. Image optimization & Sharp re-encoding
    const storage = readRepoFile(ctx.rootDir, "src/server/integrations/storage-provider.ts");
    const hasResize = storage.includes(".resize(") && storage.includes("withoutEnlargement");
    checks.push({
      id: "EFF-05",
      title: "Uploaded images resized and compressed server-side via Sharp",
      status: hasResize ? "PARTIAL" : "FAIL",
      evidence: `Static Sharp resize indicator=${hasResize}; output dimensions and size were not measured.`,
      filePaths: ["src/server/integrations/storage-provider.ts"],
    });

    // 6. Client-side lazy loading of map implementations
    const mapLoader = readRepoFile(
      ctx.rootDir,
      "src/components/maps/LocationMap.tsx"
    );
    const lazyMaps =
      mapLoader.includes("dynamic(") &&
      mapLoader.includes("ssr: false") &&
      mapLoader.includes("GoogleMapsMap") &&
      mapLoader.includes("LeafletMap");
    checks.push({
      id: "EFF-06",
      title: "Map implementations are dynamically imported without SSR",
      status: lazyMaps ? "PARTIAL" : "FAIL",
      evidence: `Static dynamic-import indicators with ssr:false=${lazyMaps}; client bundle behavior was not measured.`,
    });

    // 7. Note on N+1 / sequential AI calls in matching loop
    const sequentialExplain = matchingSvc.includes("await geminiProvider.generateMatchExplanation");
    const hasThresholdGuard =
      matchingSvc.includes('computed.categoryTier === "STRONG"') &&
      matchingSvc.includes('computed.categoryTier === "PROMISING"');
    checks.push({
      id: "EFF-07",
      title: "AI explanations are guarded by match tier and use bounded concurrency",
      status: sequentialExplain && hasThresholdGuard ? "PARTIAL" : "NOT_VERIFIED",
      evidence:
        `Static tier-guard indicators=${hasThresholdGuard}; awaited explanation inside candidate loop=${sequentialExplain}; no load test was run.`,
    });
    if (sequentialExplain) {
      findings.push({
        findingId: "EFF-MATCH-SEQ",
        parameter: "efficiency",
        severity: "LOW",
        filePath: "src/server/modules/matching/matching.service.ts",
        description:
          "AI match explanations for multiple qualifying candidates execute sequentially in a for-loop.",
        technicalImpact: "Increases tail latency when a single item matches many candidates.",
        verificationMethod: "Static analysis of runMatchingForItem",
        recommendedFix:
          "Use bounded concurrency (e.g. Promise.allSettled with batch size 3) if candidate volume grows.",
        status: "OPEN",
        verificationEvidence: "await geminiProvider.generateMatchExplanation inside candidate loop",
      });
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
