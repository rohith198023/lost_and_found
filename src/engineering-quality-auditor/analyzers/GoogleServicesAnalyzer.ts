import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import type {
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

export class GoogleServicesAnalyzer implements IParameterAnalyzer {
  public readonly key = "google-services" as const;
  public readonly displayName = "Google Services & Location Integrations";

  public async analyze(
    ctx: RepoContext
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    // 1. Google Gemini AI integration
    const geminiCode = readRepoFile(
      ctx.rootDir,
      "src/server/integrations/gemini-provider.ts"
    );
    const hasGenAiSdk = Boolean(ctx.packageJson.dependencies["@google/genai"]);
    const hasGeminiKeyHandling =
      geminiCode.includes("process.env.GEMINI_API_KEY") &&
      geminiCode.includes("isConfigured()") &&
      geminiCode.includes("withTimeout(") &&
      geminiCode.includes(".parse(");

    checks.push({
      id: "GOOG-01",
      title: "Google Gemini AI SDK (@google/genai) server-side integration, validation & timeout",
      status: hasGenAiSdk && hasGeminiKeyHandling ? "PARTIAL" : "FAIL",
      evidence: `Static SDK and implementation indicators: @google/genai=${hasGenAiSdk}, serverKey+ZodValidation+Timeout=${hasGeminiKeyHandling}; live provider behavior was not verified.`,
      filePaths: ["src/server/integrations/gemini-provider.ts"],
    });

    // 2. Google Gemini runtime key availability (honestly reported without exposing value)
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    checks.push({
      id: "GOOG-02",
      title: "Google Gemini API key configured in current environment",
      status: "NOT_VERIFIED",
      evidence: geminiConfigured
        ? "GEMINI_API_KEY is present (value redacted), but a live Gemini request was not made."
        : "GEMINI_API_KEY is not set; live Gemini behavior is unavailable.",
    });

    // 3. Google Maps Platform implementation and runtime configuration
    const mapsCode = readRepoFile(ctx.rootDir, "src/server/integrations/maps-provider.ts");
    const mapUiCode = readRepoFile(
      ctx.rootDir,
      "src/components/maps/GoogleMapsMap.tsx"
    );
    const hasGoogleMapsIntegration =
      mapsCode.includes("GoogleMapsLocationProvider") &&
      mapsCode.includes("maps.googleapis.com/maps/api/geocode/json") &&
      mapUiCode.includes("loadGoogleMapsLibrary");
    const googleMapsConfigured = Boolean(
      process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() &&
        process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()
    );

    checks.push({
      id: "GOOG-03",
      title: "Google Maps JavaScript and Geocoding APIs with fallback",
      status: hasGoogleMapsIntegration
        ? googleMapsConfigured
          ? "PARTIAL"
          : "NOT_VERIFIED"
        : "FAIL",
      evidence: !hasGoogleMapsIntegration
        ? "Google Maps client or server integration is incomplete."
        : googleMapsConfigured
          ? "Google Maps source integration and both keys are present (values redacted); live API behavior was not tested."
          : "Google Maps integration exists; both restricted API keys are required for live verification.",
      filePaths: [
        "src/components/maps/GoogleMapsMap.tsx",
        "src/server/integrations/maps-provider.ts",
      ],
    });

    checks.push({
      id: "GOOG-04",
      title: "Google OAuth is optional and is not required for Google Maps",
      status: "NOT_APPLICABLE",
      evidence:
        "OAuth is optional; the application supports email/password authentication independently.",
      notes: "Google OAuth configuration is unrelated to Google Maps API availability.",
    });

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
