import { Suspense } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  Clock,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { prisma } from "@/lib/database/prisma";
import { Badge } from "@/components/ui/Badge";
import { connection } from "next/server";
import { Card, CardContent } from "@/components/ui/Card";
import { MotionReveal } from "@/components/ui/MotionReveal";
import { MotionNumber } from "@/components/ui/MotionNumber";
import { MatchShowcase } from "@/components/marketing/MatchShowcase";
import { logger } from "@/lib/logging/logger";

async function getLivePlatformStats() {
  await connection();
  try {
    const [activeLost, activeFound, totalMatches, recovered] = await Promise.all([
      prisma.item.count({
        where: {
          itemType: "LOST",
          status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] },
        },
      }),
      prisma.item.count({
        where: {
          itemType: "FOUND",
          status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] },
        },
      }),
      prisma.match.count({ where: { status: { not: "DISMISSED" } } }),
      prisma.recovery.count({ where: { status: "RECOVERY_COMPLETED" } }),
    ]);
    return { activeLost, activeFound, totalMatches, recovered, connected: true };
  } catch (error) {
    logger.warn("Unable to load live platform statistics", {
      module: "LandingPage",
      error: error instanceof Error ? error.message : String(error),
    });
    return {
      activeLost: 0,
      activeFound: 0,
      totalMatches: 0,
      recovered: 0,
      connected: false,
    };
  }
}

async function getRecentActivity() {
  await connection();
  try {
    const [lost, found, recoveries] = await Promise.all([
      prisma.item.findMany({
        where: { itemType: "LOST", status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] } },
        include: { category: true, images: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      prisma.item.findMany({
        where: { itemType: "FOUND", status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] } },
        include: { category: true, images: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      prisma.recovery.findMany({
        where: { status: "RECOVERY_COMPLETED" },
        include: { lostItem: true, foundItem: true },
        orderBy: { updatedAt: "desc" },
        take: 3,
      }),
    ]);
    return { lost, found, recoveries, connected: true };
  } catch (error) {
    logger.warn("Unable to load recent public activity", {
      module: "LandingPage",
      error: error instanceof Error ? error.message : String(error),
    });
    return { lost: [], found: [], recoveries: [], connected: false };
  }
}

async function LiveStatsGrid() {
  const stats = await getLivePlatformStats();
  if (!stats.connected) {
    return (
      <p
        role="status"
        className="mt-14 text-center text-sm text-[var(--text-secondary)]"
      >
        Live platform statistics are temporarily unavailable.
      </p>
    );
  }

  return (
    <div className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
      {[
        { label: "Active Lost Reports", value: stats.activeLost },
        { label: "Active Found Reports", value: stats.activeFound },
        { label: "AI Matches Identified", value: stats.totalMatches },
        { label: "Items Reunited", value: stats.recovered },
      ].map((stat) => (
        <Card key={stat.label}>
          <CardContent className="p-4 sm:p-5">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {stat.label}
            </p>
            <p className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)] tabular-nums sm:text-3xl">
              <MotionNumber value={stat.value} />
            </p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

async function RecentActivitySection() {
  const recent = await getRecentActivity();
  if (!recent.connected) {
    return (
      <section
        aria-label="Recent public reports"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] py-10"
      >
        <p role="status" className="mx-auto max-w-7xl px-4 text-sm text-[var(--text-secondary)] sm:px-6 lg:px-8">
          Recent public reports are temporarily unavailable.
        </p>
      </section>
    );
  }
  if (
    recent.lost.length === 0 &&
    recent.found.length === 0 &&
    recent.recoveries.length === 0
  ) {
    return null;
  }

  return (
    <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] py-20">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="grid gap-8 lg:grid-cols-[1fr_1fr]">
          {[
            { title: "Recently lost", items: recent.lost, tone: "rose" as const },
            { title: "Recently found", items: recent.found, tone: "emerald" as const },
          ].map((group) => (
            <div key={group.title} className="min-w-0">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-semibold tracking-tight">{group.title}</h2>
                <Link href="/explore" className="text-xs font-medium text-[#9e98ff]">View all</Link>
              </div>
              <div className="space-y-2.5">
                {group.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-xs text-[var(--text-muted)]">
                    No recent public reports.
                  </div>
                ) : group.items.map((item) => (
                  <Link
                    key={item.id}
                    href={`/items/${item.id}`}
                    className="flex min-w-0 items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 transition hover:-translate-y-0.5 hover:border-[#7167f0]/40"
                  >
                    {item.images[0] ? (
                      <Image
                        src={item.images[0].url}
                        alt=""
                        width={56}
                        height={56}
                        sizes="56px"
                        unoptimized
                        className="h-14 w-14 shrink-0 rounded-lg object-cover"
                      />
                    ) : (
                      <div className="h-14 w-14 shrink-0 rounded-lg bg-[var(--bg-elevated)]" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{item.title}</p>
                      <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                        {item.category.name} · {item.locationDescription}
                      </p>
                    </div>
                    <Badge tone={group.tone} className="ml-auto shrink-0">{item.status}</Badge>
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>

        {recent.recoveries.length > 0 ? (
          <div className="mt-10">
            <p className="mb-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
              Latest completed recoveries
            </p>
            <div className="grid gap-3 sm:grid-cols-3">
              {recent.recoveries.map((recovery) => (
                <div key={recovery.id} className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4">
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <p className="mt-3 text-sm font-semibold">{recovery.lostItem.title}</p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">Reunited with {recovery.foundItem.title}</p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}

export default async function LandingPage() {
  const signals = [
    {
      label: "Visual & Image Analysis",
      weight: "30%",
      desc: "Gemini Vision extracts visual details; text summaries contribute to semantic similarity, not pixel-level identity.",
    },
    {
      label: "Semantic Description",
      weight: "25%",
      desc: "Natural-language embeddings match meaning and context beyond brittle keyword overlap.",
    },
    {
      label: "Structured Attributes",
      weight: "20%",
      desc: "Brand, model, color, material, and distinguishing features aligned with normalized scoring.",
    },
    {
      label: "Geographic Proximity",
      weight: "15%",
      desc: "Geoapify & OpenStreetMap geocoding and Haversine distance calculations rank nearby discoveries.",
    },
    {
      label: "Temporal Plausibility",
      weight: "10%",
      desc: "UTC-normalized timestamps evaluate lost-to-found intervals and reporting delays.",
    },
  ];

  const faqs = [
    {
      q: "How does AI verify ownership without leaking private details?",
      a: "Finders can record private identifying traits (such as a lock-screen wallpaper, serial suffix, or contents inside a wallet) that are never shown publicly. Gemini generates targeted verification questions from those hidden details, and an evaluator—plus human/admin review—verifies answers before contact or handover is approved.",
    },
    {
      q: "Is an AI match score treated as proof of ownership?",
      a: "Never. Match confidence scores (0–100%) only prioritize candidate pairs. Ownership requires passing structured verification questions, and uncertain cases are automatically escalated for manual review.",
    },
    {
      q: "Are my personal contact details exposed when I report an item?",
      a: "No. All initial coordination happens through our authorized, case-scoped conversation channel. Email addresses and phone numbers are never exposed in public listings.",
    },
    {
      q: "What happens if AI or location API keys are not configured in a local environment?",
      a: "The platform remains functional with deterministic attribute, geographic, and lexical matching, and clearly surfaces integration status on the system health endpoint without fabricating AI outputs.",
    },
  ];

  return (
    <div className="flex flex-col">
      {/* Hero Section */}
      <section className="animated-ambient relative isolate overflow-hidden border-b border-[var(--border-subtle)]">
        <div aria-hidden="true" className="premium-grid absolute inset-0 opacity-40" />
        <div
          aria-hidden="true"
          className="absolute left-[52%] top-[-280px] h-[620px] w-[620px] rounded-full bg-[#7167f0]/10 blur-[100px]"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-18 sm:px-6 lg:px-8 lg:py-24">
          <div className="grid items-center gap-12 lg:grid-cols-[1.08fr_.92fr]">
            <MotionReveal>
              <Badge tone="indigo" className="mb-6 border-[#7167f0]/30 bg-[#7167f0]/10">
                <Sparkles className="h-3 w-3" aria-hidden="true" />
                Gemini AI + OpenStreetMap Intelligence
              </Badge>
              <h1 className="text-balance text-5xl font-semibold leading-[1.04] tracking-[-0.045em] text-[var(--text-primary)] sm:text-6xl lg:text-[68px]">
                Lost something?
                <span className="animated-heading-accent mt-1 block">Let AI find it.</span>
              </h1>
              <p className="mt-6 max-w-xl text-base leading-7 text-[var(--text-secondary)] sm:text-lg">
                An intelligent recovery platform that connects visual evidence,
                location context, and secure ownership verification.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/report/lost"
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-[#5b4ee6] px-5 text-sm font-semibold text-white shadow-[0_12px_32px_rgba(91,78,230,.28)] transition hover:-translate-y-0.5 hover:bg-[#4e41d8]"
                >
                  Report lost item
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/report/found"
                  className="inline-flex h-12 items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-5 text-sm font-semibold text-[var(--text-primary)] transition hover:-translate-y-0.5 hover:bg-[var(--bg-subtle)]"
                >
                  Report found item
                </Link>
              </div>
              <Link
                href="/explore"
                className="mt-5 inline-flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] transition hover:text-[var(--text-primary)]"
              >
                <Search className="h-3.5 w-3.5" />
                Search active reports
              </Link>
            </MotionReveal>

            <MotionReveal delay={0.12} className="relative">
              <MatchShowcase />
            </MotionReveal>
          </div>

          {/* Real Database Statistics */}
          <Suspense
            fallback={
              <div className="mt-14 grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-24 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  />
                ))}
              </div>
            }
          >
            <LiveStatsGrid />
          </Suspense>
        </div>
      </section>

      {/* How It Works */}
      <section
        id="how-it-works"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              Autonomous Recovery Workflow
            </h2>
            <p className="mt-2 text-sm text-[var(--text-secondary)]">
              Every report triggers an auditable, privacy-preserving pipeline from
              multimodal extraction to dual-party handover confirmation.
            </p>
          </div>

          <div className="mt-10 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-4">
            {[
              {
                step: "01",
                icon: UploadCloud,
                title: "Submit Structured Report",
                desc: "Upload photos, pin the location on our interactive OpenStreetMap, and keep unique identifying traits private for verification.",
              },
              {
                step: "02",
                icon: Brain,
                title: "Multi-Signal AI Scoring",
                desc: "Gemini Vision and semantic embeddings compare visual, textual, attribute, geo, and time signals.",
              },
              {
                step: "03",
                icon: ShieldCheck,
                title: "Agentic Ownership Check",
                desc: "AI generates tailored verification questions from private details and escalates uncertain cases to admins.",
              },
              {
                step: "04",
                icon: CheckCircle2,
                title: "Secure Handover",
                desc: "Coordinate via private case chat, schedule handover, and complete dual-party confirmation.",
              },
            ].map((item) => (
              <Card key={item.step} className="bg-[var(--bg-primary)]">
                <CardContent className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-indigo-400">
                      STEP {item.step}
                    </span>
                    <item.icon className="h-4 w-4 text-[var(--text-secondary)]" aria-hidden="true" />
                  </div>
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {item.desc}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Recent Live Reports */}
      <Suspense fallback={null}>
        <RecentActivitySection />
      </Suspense>

      {/* AI Matching Signals */}
      <section className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5 space-y-4">
              <Badge tone="cyan">Explainable AI Engine</Badge>
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
                Five Weighted Signals. Zero Black-Box Guessing.
              </h2>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Every candidate match records its exact signal breakdown,
                algorithm version, geographic distance, and AI-generated
                explanation so owners and finders understand why two reports
                were paired.
              </p>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-secondary)] space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-emerald-400">85–100%</span>
                  <span>Strong potential match</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-indigo-400">65–84%</span>
                  <span>Promising potential match</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-amber-400">40–64%</span>
                  <span>Weak potential match</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-medium text-[var(--text-muted)]">&lt; 40%</span>
                  <span>Filtered out automatically</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 space-y-3">
              {signals.map((sig) => (
                <div
                  key={sig.label}
                  className="flex items-start justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4"
                >
                  <div className="space-y-1">
                    <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                      {sig.label}
                    </h3>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                      {sig.desc}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-300 tabular-nums">
                    {sig.weight}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Trust & Safety */}
      <section
        id="trust-safety"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Enterprise Trust, Privacy &amp; Security
          </h2>
          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            {[
              {
                icon: Lock,
                title: "Private Detail Isolation",
                desc: "Sensitive identifying details are redacted from all public APIs and only used inside the verification workflow.",
              },
              {
                icon: MapPin,
                title: "EXIF & Metadata Stripping",
                desc: "Uploaded photos are validated via magic-byte signatures and re-encoded through Sharp to strip hidden GPS metadata.",
              },
              {
                icon: Clock,
                title: "Full Audit Trail",
                desc: "Every match, AI assessment, verification decision, and handover confirmation is logged with correlation IDs.",
              },
            ].map((item) => (
              <Card key={item.title} className="bg-[var(--bg-primary)]">
                <CardContent className="space-y-2.5">
                  <item.icon className="h-5 w-5 text-indigo-400" aria-hidden="true" />
                  <h3 className="text-base font-semibold text-[var(--text-primary)]">
                    {item.title}
                  </h3>
                  <p className="text-sm text-[var(--text-secondary)]">
                    {item.desc}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="bg-[var(--bg-primary)] py-20">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <h2 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)] sm:text-3xl">
            Frequently Asked Questions
          </h2>
          <div className="mt-8 space-y-4">
            {faqs.map((faq) => (
              <Card key={faq.q}>
                <CardContent className="space-y-2">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {faq.q}
                  </h3>
                  <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                    {faq.a}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
