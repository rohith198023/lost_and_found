"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Compass } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { motion } from "motion/react";

interface RecoveryRow {
  id: string;
  status: string;
  handoverLocation: string | null;
  handoverAt: string | null;
  lostItem: { id: string; title: string };
  foundItem: { id: string; title: string };
  claimant: { name: string };
  finder: { name: string };
  match: { confidenceScore: number };
}

export default function RecoveriesPage() {
  const router = useRouter();
  const [recoveries, setRecoveries] = useState<RecoveryRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadRecoveries = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/recoveries", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error("Recovery list request failed");
      const data = (await res.json()) as { recoveries?: RecoveryRow[] };
      setLoadError(null);
      setRecoveries(data.recoveries ?? []);
    } catch {
      setLoadError("Unable to load recovery cases. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(loadRecoveries);
  }, [loadRecoveries]);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">Handover operations</p>
        <h1 className="text-3xl font-semibold tracking-[-0.03em]">
          Recovery Center
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Track ownership confirmation, schedule safe handovers, and confirm
          completed recoveries.
        </p>
      </div>

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      ) : loadError ? (
        <ErrorNotice
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void loadRecoveries();
          }}
        />
      ) : recoveries.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="No active recovery cases"
          description="Recovery cases appear here once you initiate verification on a potential match."
          action={
            <Link
              href="/matches"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
            >
              View AI Matches
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {recoveries.map((rec, index) => (
            <motion.div key={rec.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.38, delay: index * 0.06 }}>
            <Link href={`/recoveries/${rec.id}`} className="block">
              <Card className="hover:border-indigo-500/50 transition-colors">
                <CardContent className="p-5 flex items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge
                        tone={
                          rec.status === "RECOVERY_COMPLETED"
                            ? "emerald"
                            : rec.status === "DISPUTED"
                              ? "rose"
                              : "indigo"
                        }
                      >
                        {rec.status.replace(/_/g, " ")}
                      </Badge>
                      <span className="text-xs text-[var(--text-muted)]">
                        Match {rec.match.confidenceScore.toFixed(0)}%
                      </span>
                    </div>
                    <h2 className="text-sm font-semibold">
                      {rec.lostItem.title} ↔ {rec.foundItem.title}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Claimant: {rec.claimant.name} · Finder: {rec.finder.name}
                      {rec.handoverLocation
                        ? ` · Handover: ${rec.handoverLocation}`
                        : ""}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </CardContent>
              </Card>
            </Link>
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
}
