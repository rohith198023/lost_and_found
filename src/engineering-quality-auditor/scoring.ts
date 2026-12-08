import type { CheckStatus, RequirementCheck } from "./types";

const STATUS_POINTS: Record<CheckStatus, number | null> = {
  PASS: 1.0,
  PARTIAL: 0.5,
  FAIL: 0.0,
  NOT_VERIFIED: 0.0,
  BLOCKED: 0.0,
  NOT_APPLICABLE: null,
};

/**
 * Evidence-based deterministic scoring:
 * - Each applicable check contributes 1.0 (PASS), 0.5 (PARTIAL), or 0.0 (FAIL / NOT_VERIFIED / BLOCKED).
 * - NOT_APPLICABLE checks are excluded from the denominator.
 * - Score is rounded to 1 decimal place on a 0-10 scale.
 * - A 10.0 is mathematically impossible unless 100% of applicable checks are PASS.
 */
export function calculateParameterScore(checks: RequirementCheck[]): {
  score: number;
  explanation: string;
} {
  let earned = 0;
  let applicable = 0;
  const counts: Record<CheckStatus, number> = {
    PASS: 0,
    PARTIAL: 0,
    FAIL: 0,
    NOT_VERIFIED: 0,
    BLOCKED: 0,
    NOT_APPLICABLE: 0,
  };

  for (const check of checks) {
    counts[check.status] += 1;
    const pts = STATUS_POINTS[check.status];
    if (pts !== null) {
      applicable += 1;
      earned += pts;
    }
  }

  if (applicable === 0) {
    return {
      score: 0,
      explanation: "No applicable checks were evaluated.",
    };
  }

  const raw = (earned / applicable) * 10;
  const score = Math.round(raw * 10) / 10;

  return {
    score,
    explanation: `${earned.toFixed(1)}/${applicable} applicable checks earned (${counts.PASS} PASS, ${counts.PARTIAL} PARTIAL, ${counts.FAIL} FAIL, ${counts.NOT_VERIFIED} NOT_VERIFIED, ${counts.BLOCKED} BLOCKED, ${counts.NOT_APPLICABLE} N/A) => ${score.toFixed(1)}/10.`,
  };
}
