"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  Compass,
  PlusCircle,
  Shield,
  Sparkles,
} from "lucide-react";
import { motion } from "motion/react";
import { MotionNumber } from "@/components/ui/MotionNumber";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ErrorNotice } from "@/components/ui/ErrorNotice";

interface AnalyticsResponse {
  publicStats: {
    activeLostCount: number;
    activeFoundCount: number;
    totalMatchesCount: number;
    recoveredCount: number;
    categoriesBreakdown: Array<{ id: string; name: string; count: number }>;
  };
  userStats?: {
    userLostCount: number;
    userFoundCount: number;
    userMatchesCount: number;
    userPendingVerifications: number;
    userRecoveriesCount: number;
    recentActivity: Array<{
      id: string;
      action: string;
      entityType: string;
      createdAt: string;
    }>;
    topMatches: Array<{
      id: string;
      confidenceScore: number;
      categoryTier: string;
      lostItem: { id: string; title: string; locationDescription: string };
      foundItem: { id: string; title: string; locationDescription: string };
    }>;
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/analytics", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error("Analytics request failed");
      const json = (await res.json()) as AnalyticsResponse;
      if (!json.userStats) {
        router.push("/login");
        return;
      }
      setLoadError(null);
      setData(json);
    } catch {
      setLoadError("Unable to load dashboard data. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, [loadData]);

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <div className="dashboard-scan h-10 w-64 rounded-lg bg-[var(--bg-surface)]" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="dashboard-scan h-28 rounded-xl bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      </div>
    );
  }

  if (loadError || !data?.userStats) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorNotice
          message={loadError ?? "Unable to load dashboard data."}
          onRetry={() => {
            setLoading(true);
            void loadData();
          }}
        />
      </div>
    );
  }

  const { publicStats, userStats } = data;

  const kpis = [
    { label: "Platform Active Lost", value: publicStats.activeLostCount },
    { label: "Platform Active Found", value: publicStats.activeFoundCount },
    { label: "Your Potential Matches", value: userStats.userMatchesCount },
    {
      label: "Pending Verifications",
      value: userStats.userPendingVerifications,
    },
    { label: "Your Recovery Cases", value: userStats.userRecoveriesCount },
    { label: "Platform Recovered", value: publicStats.recoveredCount },
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-7">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between"
      >
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Recovery intelligence
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">
            Recovery Command Center
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Real-time metrics, AI match recommendations, and verification tasks.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/report/lost"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
          >
            <PlusCircle className="h-3.5 w-3.5 text-rose-400" />
            Report Lost
          </Link>
          <Link
            href="/report/found"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-xs font-medium text-white hover:bg-indigo-500"
          >
            <PlusCircle className="h-3.5 w-3.5" />
            Report Found
          </Link>
        </div>
      </motion.div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {kpis.map((kpi, index) => (
          <motion.div
            key={kpi.label}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, delay: index * 0.05 }}
          >
          <Card className="h-full">
            <CardContent className="p-4">
              <p className="text-[11px] leading-4 text-[var(--text-muted)]">{kpi.label}</p>
              <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums">
                <MotionNumber value={kpi.value} />
              </p>
            </CardContent>
          </Card>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Match Recommendations */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4 text-indigo-400" />
              Top AI Match Recommendations
            </div>
            <Link
              href="/matches"
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300"
            >
              View all →
            </Link>
          </CardHeader>
          <CardContent className="divide-y divide-[var(--border-subtle)] p-0">
            {userStats.topMatches.length === 0 ? (
              <div className="p-6 text-sm text-[var(--text-secondary)]">
                No AI matches identified for your reports yet. Submit a lost or
                found report to begin automated matching.
              </div>
            ) : (
              userStats.topMatches.map((m) => (
                <Link
                  key={m.id}
                  href={`/matches?highlight=${m.id}`}
                  className="flex items-center justify-between gap-4 p-4 hover:bg-[var(--bg-elevated)]/60 transition-colors"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <Badge
                        tone={
                          m.categoryTier === "STRONG"
                            ? "emerald"
                            : m.categoryTier === "PROMISING"
                              ? "indigo"
                              : "amber"
                        }
                      >
                        {m.confidenceScore.toFixed(1)}% · {m.categoryTier}
                      </Badge>
                    </div>
                    <p className="text-sm font-medium truncate">
                      {m.lostItem.title} ↔ {m.foundItem.title}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] truncate">
                      {m.lostItem.locationDescription}
                    </p>
                  </div>
                  <ArrowRight className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                </Link>
              ))
            )}
          </CardContent>
        </Card>

        {/* Recent Activity & Category Insights */}
        <div className="space-y-6">
          <Card>
            <CardHeader className="flex items-center gap-2 text-sm font-semibold">
              <Activity className="h-4 w-4 text-cyan-400" />
              Recent Activity
            </CardHeader>
            <CardContent className="space-y-3">
              {userStats.recentActivity.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  No recent activity recorded.
                </p>
              ) : (
                userStats.recentActivity.map((act) => (
                  <div
                    key={act.id}
                    className="flex items-center justify-between text-xs"
                  >
                    <span className="font-medium text-[var(--text-primary)]">
                      {act.action.replace(/_/g, " ")}
                    </span>
                    <span className="text-[var(--text-muted)]">
                      {new Date(act.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex items-center gap-2 text-sm font-semibold">
              <Compass className="h-4 w-4 text-emerald-400" />
              Category Volume
            </CardHeader>
            <CardContent className="space-y-2.5">
              {publicStats.categoriesBreakdown.slice(0, 6).map((cat) => (
                <div
                  key={cat.id}
                  className="flex items-center justify-between text-xs"
                >
                  <span className="text-[var(--text-secondary)]">
                    {cat.name}
                  </span>
                  <span className="font-mono font-medium tabular-nums">
                    {cat.count}
                  </span>
                </div>
              ))}
            </CardContent>
          </Card>

          <div className="grid grid-cols-2 gap-2">
            <Link
              href="/verifications"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <Shield className="h-3.5 w-3.5 text-indigo-400" />
              Verifications
            </Link>
            <Link
              href="/recoveries"
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs font-medium hover:bg-[var(--bg-elevated)]"
            >
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
              Recoveries
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
