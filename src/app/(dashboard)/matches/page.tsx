"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, ShieldCheck, Sparkles, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { motion } from "motion/react";

interface MatchItem {
  id: string;
  ownerId: string;
  title: string;
  locationDescription: string;
  eventAt: string;
  category: { name: string };
  images: Array<{ url: string }>;
}

interface MatchRecord {
  id: string;
  confidenceScore: number;
  imageSimilarity: number;
  descriptionSimilarity: number;
  attributeSimilarity: number;
  locationSimilarity: number;
  timeSimilarity: number;
  algorithmVersion: string;
  explanation: string;
  categoryTier: "STRONG" | "PROMISING" | "WEAK" | "BELOW_THRESHOLD";
  status: string;
  lostItem: MatchItem;
  foundItem: MatchItem;
  verificationRequests: Array<{ id: string; status: string }>;
  recovery: { id: string; status: string } | null;
}

function MatchesPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const highlightId = searchParams.get("highlight");
  const [tierFilter, setTierFilter] = useState<string>("");
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadMatches = useCallback(async () => {
    const url = tierFilter
      ? `/api/v1/matches?tier=${encodeURIComponent(tierFilter)}`
      : "/api/v1/matches";
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error("Matches request failed");
      const data = (await res.json()) as { data: MatchRecord[] };
      setLoadError(null);
      setMatches(data.data ?? []);
    } catch {
      setLoadError("Unable to load candidate matches. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router, tierFilter]);

  useEffect(() => {
    void Promise.resolve().then(loadMatches);
  }, [loadMatches]);

  async function handleStartVerification(matchId: string) {
    setBusyId(matchId);
    setActionError(null);
    try {
      const res = await fetch("/api/v1/verifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ matchId }),
      });
      if (res.ok) {
        router.push("/verifications");
      } else {
        setActionError("Unable to start ownership verification. Please retry.");
      }
    } catch {
      setActionError("Unable to start ownership verification. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDismiss(matchId: string) {
    setBusyId(matchId);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/matches/${matchId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "DISMISSED" }),
      });
      if (res.ok) {
        setMatches((prev) => prev.filter((m) => m.id !== matchId));
      } else {
        setActionError("Unable to dismiss this match. Please retry.");
      }
    } catch {
      setActionError("Unable to dismiss this match. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
          Candidate intelligence
        </p>
        <h1 className="text-3xl font-semibold tracking-[-0.03em]">
          AI Matching Center
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Multi-signal matches ranked by image, semantic description, attribute,
          geographic, and temporal similarity.
        </p>
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-xs text-amber-200">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Match confidence scores prioritize candidate pairs and are never
          treated as proof of ownership. Ownership must be confirmed through
          structured verification questions.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {[
          { label: "All Tiers", val: "" },
          { label: "Strong (85%+)", val: "STRONG" },
          { label: "Promising (65–84%)", val: "PROMISING" },
          { label: "Weak (40–64%)", val: "WEAK" },
        ].map((t) => (
          <Button
            key={t.val || "all"}
            size="sm"
            variant={tierFilter === t.val ? "primary" : "outline"}
            onClick={() => {
              setLoading(true);
              setTierFilter(t.val);
            }}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {actionError ? <ErrorNotice message={actionError} /> : null}

      {loading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <div
              key={i}
              className="h-48 animate-pulse rounded-xl bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : loadError ? (
        <ErrorNotice
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void loadMatches();
          }}
        />
      ) : matches.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No candidate matches yet"
          description="Once you report a lost or found item, our AI matching engine automatically evaluates compatible reports."
          action={
            <Link
              href="/explore"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
            >
              Explore Active Reports
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {matches.map((m, index) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.42, delay: index * 0.06 }}
            >
            <Card
              className={
                highlightId === m.id ? "ring-2 ring-[#7167f0] border-[#7167f0]/70" : ""
              }
            >
              <CardContent className="p-6 space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge
                      tone={
                        m.categoryTier === "STRONG"
                          ? "emerald"
                          : m.categoryTier === "PROMISING"
                            ? "indigo"
                            : "amber"
                      }
                    >
                      {m.confidenceScore.toFixed(1)}% Confidence ·{" "}
                      {m.categoryTier}
                    </Badge>
                    <Badge tone="neutral">{m.status.replace(/_/g, " ")}</Badge>
                    <span className="font-mono text-[11px] text-[var(--text-muted)]">
                      {m.algorithmVersion}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {m.verificationRequests[0] ? (
                      <Link
                        href="/verifications"
                        className="inline-flex h-8 items-center gap-1.5 rounded-md bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500"
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Open Verification
                      </Link>
                    ) : (
                      <Button
                        size="sm"
                        loading={busyId === m.id}
                        onClick={() => handleStartVerification(m.id)}
                      >
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Start Ownership Verification
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === m.id}
                      onClick={() => handleDismiss(m.id)}
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Dismiss
                    </Button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <Link
                    href={`/items/${m.lostItem.id}`}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 hover:border-indigo-500/40"
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                      Lost Report
                    </span>
                    <p className="mt-1 text-sm font-semibold">{m.lostItem.title}</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {m.lostItem.locationDescription}
                    </p>
                  </Link>
                  <Link
                    href={`/items/${m.foundItem.id}`}
                    className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 hover:border-indigo-500/40"
                  >
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                      Found Report
                    </span>
                    <p className="mt-1 text-sm font-semibold">{m.foundItem.title}</p>
                    <p className="mt-1 text-xs text-[var(--text-secondary)]">
                      {m.foundItem.locationDescription}
                    </p>
                  </Link>
                </div>

                <p className="text-xs leading-relaxed text-[var(--text-secondary)] rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3.5">
                  <span className="font-semibold text-indigo-300">
                    AI Explanation:{" "}
                  </span>
                  {m.explanation}
                </p>

                {/* 5 Signal Breakdown */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {[
                    { label: "Image (30%)", val: m.imageSimilarity },
                    { label: "Description (25%)", val: m.descriptionSimilarity },
                    { label: "Attributes (20%)", val: m.attributeSimilarity },
                    { label: "Location (15%)", val: m.locationSimilarity },
                    { label: "Time (10%)", val: m.timeSimilarity },
                  ].map((sig) => (
                    <div
                      key={sig.label}
                      className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                    >
                      <p className="text-[11px] text-[var(--text-muted)]">
                        {sig.label}
                      </p>
                      <p className="mt-1 font-mono text-sm font-semibold tabular-nums">
                        {sig.val.toFixed(0)}%
                      </p>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function MatchesPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
          <div className="h-48 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
        </div>
      }
    >
      <MatchesPageInner />
    </Suspense>
  );
}
