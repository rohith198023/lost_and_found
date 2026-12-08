import { readRepoFile } from "../repo-scanner";
import { calculateParameterScore } from "../scoring";
import { runSafeCommand } from "../exec-helper";
import type {
  AuditExecutionOptions,
  AuditFinding,
  IParameterAnalyzer,
  ParameterReport,
  RepoContext,
  RequirementCheck,
} from "../types";

export class SecurityAnalyzer implements IParameterAnalyzer {
  public readonly key = "security" as const;
  public readonly displayName = "Application & AI Security";

  public async analyze(
    ctx: RepoContext,
    options: AuditExecutionOptions
  ): Promise<ParameterReport> {
    const checks: RequirementCheck[] = [];
    const findings: AuditFinding[] = [];

    // 1. Argon2id password hashing + SHA-256 session tokens
    const pwCode = readRepoFile(ctx.rootDir, "src/lib/security/password.ts");
    const sessionCode = readRepoFile(ctx.rootDir, "src/server/middleware/session.ts");
    const hasArgon2 = pwCode.includes("argon2id");
    const hasHttpOnlySession =
      sessionCode.includes("httpOnly: true") &&
      sessionCode.includes("hashToken(") &&
      sessionCode.includes('sameSite: "lax"');

    checks.push({
      id: "SEC-01",
      title: "Argon2id password hashing & hashed HttpOnly session cookies",
      status: hasArgon2 && hasHttpOnlySession ? "PARTIAL" : "FAIL",
      evidence: `Static source indicators: argon2id=${hasArgon2}, httpOnly+hashedSession=${hasHttpOnlySession}; complete auth lifecycle behavior was not verified.`,
      filePaths: ["src/lib/security/password.ts", "src/server/middleware/session.ts"],
    });

    // 2. Server-side auth & admin RBAC checks on protected routes
    const adminRoutes = ctx.apiRoutes.filter((r) => r.includes("/api/v1/admin/"));
    const adminGuarded = adminRoutes.every((r) =>
      readRepoFile(ctx.rootDir, r).includes("requireAdmin: true")
    );
    checks.push({
      id: "SEC-02",
      title: "All admin API routes enforce requireAdmin: true",
      status: adminRoutes.length > 0 && adminGuarded ? "PARTIAL" : "FAIL",
      evidence: `${adminRoutes.length} admin route sources contain requireAdmin: true=${adminGuarded}; authorization behavior was not exercised.`,
      filePaths: adminRoutes,
    });

    // 3. File upload magic-byte validation & Sharp EXIF stripping
    const fileVal = readRepoFile(ctx.rootDir, "src/lib/security/file-validation.ts");
    const storageProv = readRepoFile(ctx.rootDir, "src/server/integrations/storage-provider.ts");
    const hasMagicBytes = fileVal.includes("detectImageMimeFromMagicBytes");
    const hasSharpStrip = storageProv.includes("sharp(") && storageProv.includes(".rotate()");
    checks.push({
      id: "SEC-03",
      title: "Image upload magic-byte verification & Sharp EXIF stripping",
      status: hasMagicBytes && hasSharpStrip ? "PARTIAL" : "FAIL",
      evidence: `Static upload-control indicators: magicBytes=${hasMagicBytes}, sharpReencode=${hasSharpStrip}; malicious uploads and output metadata were not exercised.`,
      filePaths: [
        "src/lib/security/file-validation.ts",
        "src/server/integrations/storage-provider.ts",
      ],
    });

    // 4. Secret isolation: no GEMINI_API_KEY / DATABASE_URL / RESEND_API_KEY in client code or NEXT_PUBLIC_
    const clientFiles = ctx.srcFiles.filter(
      (f) =>
        (f.endsWith(".tsx") || f.endsWith(".ts")) &&
        !f.startsWith("src/server/") &&
        !f.startsWith("src/app/api/") &&
        !f.startsWith("src/engineering-quality-auditor/")
    );
    const leakedSecretRefs: string[] = [];
    for (const f of clientFiles) {
      const content = readRepoFile(ctx.rootDir, f);
      if (
        /GEMINI_API_KEY|DATABASE_URL|DIRECT_URL|RESEND_API_KEY|GOOGLE_CLIENT_SECRET|SESSION_SECRET/.test(
          content
        )
      ) {
        leakedSecretRefs.push(f);
      }
    }
    const gitignore = readRepoFile(ctx.rootDir, ".gitignore");
    const envIgnored = /^\.env$/m.test(gitignore) || gitignore.includes(".env");
    checks.push({
      id: "SEC-04",
      title: "Server-side secret isolation & .env gitignore protection",
      status: leakedSecretRefs.length === 0 && envIgnored ? "PASS" : "FAIL",
      evidence: `clientSecretRefs=${leakedSecretRefs.length}, envInGitignore=${envIgnored}`,
    });

    // 5. Security headers in next.config.ts
    const nextConfig = readRepoFile(ctx.rootDir, "next.config.ts");
    const hasSecHeaders =
      nextConfig.includes("X-Content-Type-Options") &&
      nextConfig.includes("X-Frame-Options") &&
      nextConfig.includes("Referrer-Policy");
    checks.push({
      id: "SEC-05",
      title: "HTTP security headers configured in next.config.ts",
      status: hasSecHeaders ? "PARTIAL" : "FAIL",
      evidence: hasSecHeaders
        ? "Static configuration contains key security headers; deployed response headers were not checked."
        : "Security headers missing from next.config.ts",
      filePaths: ["next.config.ts"],
    });

    // 6. AI prompt injection guard & human-in-the-loop verification
    const promptGuard = readRepoFile(ctx.rootDir, "src/lib/security/prompt-guard.ts");
    const geminiProv = readRepoFile(ctx.rootDir, "src/server/integrations/gemini-provider.ts");
    const verService = readRepoFile(
      ctx.rootDir,
      "src/server/modules/verification/verification.service.ts"
    );
    const hasPromptGuard =
      promptGuard.includes("wrapUntrustedBlock") &&
      geminiProv.includes("wrapUntrustedBlock");
    const noAutoApprove =
      geminiProv.includes("NEEDS_HUMAN_REVIEW") &&
      verService.includes("AI_RECOMMENDED_PASS");
    checks.push({
      id: "SEC-06",
      title: "AI prompt-injection isolation & non-autonomous ownership approval",
      status: hasPromptGuard && noAutoApprove ? "PARTIAL" : "FAIL",
      evidence: `Static prompt-guard and review-state indicators: promptGuard=${hasPromptGuard}, humanReviewRequired=${noAutoApprove}; adversarial workflow behavior was not exercised.`,
      filePaths: [
        "src/lib/security/prompt-guard.ts",
        "src/server/integrations/gemini-provider.ts",
        "src/server/modules/verification/verification.service.ts",
      ],
    });

    // 7. Dependency vulnerability check (npm audit --omit=dev)
    if (options.executeCommands) {
      const audit = runSafeCommand("npm audit --omit=dev --json", ctx.rootDir, 60_000);
      try {
        const parsed = JSON.parse(audit.stdout || "{}") as {
          metadata?: { vulnerabilities?: Record<string, number> };
        };
        const vulns = parsed.metadata?.vulnerabilities ?? {};
        const critical = vulns.critical ?? 0;
        const high = vulns.high ?? 0;
        checks.push({
          id: "SEC-07",
          title: "Production dependency vulnerability scan (npm audit --omit=dev)",
          status: critical === 0 && high === 0 ? "PASS" : critical === 0 ? "PARTIAL" : "FAIL",
          evidence: `critical=${critical}, high=${high}, moderate=${vulns.moderate ?? 0}, low=${vulns.low ?? 0}`,
        });
        if (high > 0 || critical > 0) {
          findings.push({
            findingId: "SEC-NPM-AUDIT",
            parameter: "security",
            severity: critical > 0 ? "CRITICAL" : "HIGH",
            filePath: "package.json",
            description: `npm audit --omit=dev reported ${critical} critical and ${high} high vulnerabilities (prisma/@prisma/config transitive dependencies).`,
            technicalImpact: "Transitive CLI dependency vulnerabilities reported in production dependency tree.",
            verificationMethod: "npm audit --omit=dev --json",
            recommendedFix:
              "Move `prisma` CLI from `dependencies` to `devDependencies` (if not needed at runtime) or upgrade Prisma when ready for v7 major migration.",
            status: "OPEN",
            verificationEvidence: JSON.stringify(vulns),
          });
        }
      } catch {
        checks.push({
          id: "SEC-07",
          title: "Production dependency vulnerability scan (npm audit --omit=dev)",
          status: "NOT_VERIFIED",
          evidence: "Could not parse npm audit JSON output.",
        });
      }
    } else {
      checks.push({
        id: "SEC-07",
        title: "Production dependency vulnerability scan (npm audit --omit=dev)",
        status: "NOT_VERIFIED",
        evidence: "Command execution disabled (--no-exec).",
      });
    }

    // 8. In-memory rate limiting limitation check
    const rateLimitCode = readRepoFile(ctx.rootDir, "src/server/middleware/rate-limit.ts");
    const isInMemoryRateLimit = rateLimitCode.includes("new Map<string, RateLimitBucket>");
    checks.push({
      id: "SEC-08",
      title: "Rate limiting implemented across sensitive endpoints",
      status: isInMemoryRateLimit ? "PARTIAL" : "NOT_VERIFIED",
      evidence: isInMemoryRateLimit
        ? "In-memory Map rate limiter active (effective single-instance; requires Redis/Upstash for multi-instance horizontal scaling)."
        : "No process-local Map pattern detected; distributed rate-limit behavior was not verified.",
      filePaths: ["src/server/middleware/rate-limit.ts"],
    });
    if (isInMemoryRateLimit) {
      findings.push({
        findingId: "SEC-RATELIMIT-MEM",
        parameter: "security",
        severity: "LOW",
        filePath: "src/server/middleware/rate-limit.ts",
        description: "Rate limiter uses process-local Map storage.",
        technicalImpact: "Rate limits do not synchronize across multiple serverless/container instances.",
        verificationMethod: "Static inspection of rate-limit.ts",
        recommendedFix: "Back rate limiting with Redis/Upstash in multi-instance production deployments.",
        status: "ACCEPTED_RISK",
        verificationEvidence: "const buckets = new Map<string, RateLimitBucket>();",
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
