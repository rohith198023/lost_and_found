import { GoogleGenAI } from "@google/genai";
import type { ParameterReport } from "./types";

/**
 * Optional AI contextual synthesis.
 * - Never sends .env, secrets, or raw source files containing credentials.
 * - Only summarizes anonymized structural scorecard metrics and finding IDs.
 * - Falls back cleanly when --ai is not enabled or GEMINI_API_KEY is absent.
 */
export async function generateContextualAIReview(
  reports: ParameterReport[],
  enabled: boolean
): Promise<string | undefined> {
  if (!enabled) return undefined;
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    return "AI contextual review skipped: GEMINI_API_KEY is not configured.";
  }

  const summary = reports.map((r) => ({
    parameter: r.displayName,
    score: r.actualScore,
    explanation: r.scoringExplanation,
    openFindings: r.findings
      .filter((f) => f.status === "OPEN")
      .map((f) => ({ id: f.findingId, severity: f.severity, file: f.filePath })),
  }));

  try {
    const client = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-2.5-flash";
    const prompt = [
      "You are an enterprise software architecture reviewer.",
      "Given ONLY these deterministic audit metrics (do NOT invent any new findings or scores), provide 3 concise, prioritized engineering recommendations:",
      JSON.stringify(summary, null, 2),
    ].join("\n\n");

    const response = await client.models.generateContent({
      model,
      contents: prompt,
      config: { temperature: 0.2 },
    });

    return (
      response.text?.trim() ||
      "AI contextual review returned an empty response."
    );
  } catch (error) {
    const errorType = error instanceof Error ? error.name : "UnknownError";
    return `AI contextual review failed (${errorType}); inspect provider configuration and server logs.`;
  }
}
