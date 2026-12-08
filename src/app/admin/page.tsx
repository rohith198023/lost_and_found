"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Activity, AlertCircle, FolderPlus, Server, Shield, Users } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { motion } from "motion/react";
import { MotionNumber } from "@/components/ui/MotionNumber";
import { ErrorNotice } from "@/components/ui/ErrorNotice";

interface AdminOverview {
  metrics: {
    totalUsers: number;
    flaggedUsers: number;
    totalItems: number;
    totalMatches: number;
    openReports: number;
    escalatedVerifications: number;
    completedRecoveries: number;
  };
  users: Array<{
    id: string;
    name: string;
    email: string;
    role: "USER" | "ADMIN";
    status: "ACTIVE" | "SUSPENDED" | "FLAGGED";
    _count: { items: number };
  }>;
  reports: Array<{
    id: string;
    reason: string;
    description: string;
    status: string;
    reporter: { name: string; email: string };
    targetItem: { title: string } | null;
  }>;
  auditLogs: Array<{
    id: string;
    actorType: string;
    action: string;
    entityType: string;
    entityId: string;
    createdAt: string;
  }>;
  categories: Array<{
    id: string;
    slug: string;
    name: string;
    isActive: boolean;
    _count: { items: number };
  }>;
}

interface HealthData {
  status: string;
  services: {
    database: { healthy: boolean; latencyMs: number | null };
    geminiAI: { configured: boolean; provider: string };
    locationService: { configured: boolean; provider?: string };
    email: { configured: boolean };
  };
}

export default function AdminPage() {
  const router = useRouter();
  const [data, setData] = useState<AdminOverview | null>(null);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [catName, setCatName] = useState("");
  const [catSlug, setCatSlug] = useState("");
  const [catError, setCatError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [res, healthRes] = await Promise.all([
        fetch("/api/v1/admin/overview", { cache: "no-store" }),
        fetch("/api/v1/health", { cache: "no-store" }),
      ]);
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.status === 403) {
        setError("Administrator role is required to access this console.");
        return;
      }
      if (!res.ok) throw new Error("Admin overview request failed");
      setError(null);
      setData((await res.json()) as AdminOverview);
      setHealth(
        healthRes.ok ? ((await healthRes.json()) as HealthData) : null
      );
    } catch {
      setError("Unable to load the admin console. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function handleCreateCategory(e: React.FormEvent) {
    e.preventDefault();
    setCatError(null);
    try {
      const res = await fetch("/api/v1/admin/categories", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: catName.trim(),
          slug: catSlug.trim().toLowerCase(),
        }),
      });
      if (!res.ok) {
        const json = (await res.json()) as { error?: { message: string } };
        setCatError(json.error?.message ?? "Failed to create category.");
        return;
      }
      setCatName("");
      setCatSlug("");
      await load();
    } catch {
      setCatError("Unable to create the category. Please try again.");
    }
  }

  async function toggleUserStatus(
    userId: string,
    status: "ACTIVE" | "SUSPENDED"
  ) {
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/admin/users/${userId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("User update failed");
      await load();
    } catch {
      setActionError("Unable to update this user. Please try again.");
    }
  }

  async function resolveReport(reportId: string, status: "RESOLVED" | "DISMISSED") {
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/admin/reports/${reportId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status, resolutionNotes: `Marked ${status} by admin` }),
      });
      if (!res.ok) throw new Error("Report update failed");
      await load();
    } catch {
      setActionError("Unable to update this report. Please try again.");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-10">
        <div className="h-80 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-3">
        {error?.includes("Administrator role") ? (
          <>
            <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
            <h1 className="text-xl font-semibold">Access Restricted</h1>
            <p className="text-sm text-[var(--text-secondary)]">{error}</p>
          </>
        ) : (
          <ErrorNotice
            message={error ?? "Unable to load admin console."}
            onRetry={() => {
              setLoading(true);
              void load();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-8">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">Platform operations</p>
        <h1 className="text-3xl font-semibold tracking-[-0.03em] flex items-center gap-2">
          <Shield className="h-5 w-5 text-indigo-400" />
          Administration &amp; Governance Console
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Monitor platform health, moderate reports, manage users, and inspect
          auditable agent actions.
        </p>
      </div>
      {actionError ? <ErrorNotice message={actionError} /> : null}

      {/* Metrics */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-7">
        {[
          { label: "Users", val: data.metrics.totalUsers },
          { label: "Flagged", val: data.metrics.flaggedUsers },
          { label: "Items", val: data.metrics.totalItems },
          { label: "Matches", val: data.metrics.totalMatches },
          { label: "Open Reports", val: data.metrics.openReports },
          { label: "Escalated", val: data.metrics.escalatedVerifications },
          { label: "Recovered", val: data.metrics.completedRecoveries },
        ].map((m, index) => (
          <motion.div key={m.label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.35, delay: index * 0.04 }}>
          <Card>
            <CardContent className="p-4">
              <p className="text-xs text-[var(--text-muted)]">{m.label}</p>
              <p className="mt-1.5 text-2xl font-semibold tabular-nums">
                <MotionNumber value={m.val} />
              </p>
            </CardContent>
          </Card>
          </motion.div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* User Management */}
        <Card>
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <Users className="h-4 w-4 text-indigo-400" />
            User Management
          </CardHeader>
          <CardContent
            className="divide-y divide-[var(--border-subtle)] p-0 max-h-96 overflow-y-auto focus:outline-none focus:ring-2 focus:ring-indigo-500"
            tabIndex={0}
            role="region"
            aria-label="User management list"
          >
            {data.users.map((u) => (
              <div
                key={u.id}
                className="flex items-center justify-between gap-3 p-4 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold truncate">
                    {u.name}{" "}
                    <Badge tone={u.role === "ADMIN" ? "indigo" : "neutral"}>
                      {u.role}
                    </Badge>
                  </p>
                  <p className="text-[var(--text-muted)] truncate">
                    {u.email} · {u._count.items} items
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Badge tone={u.status === "ACTIVE" ? "emerald" : "rose"}>
                    {u.status}
                  </Badge>
                  {u.role !== "ADMIN" ? (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        toggleUserStatus(
                          u.id,
                          u.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE"
                        )
                      }
                    >
                      {u.status === "ACTIVE" ? "Suspend" : "Activate"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Reports & Disputes */}
        <Card>
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <AlertCircle className="h-4 w-4 text-amber-400" />
            Moderation Queue &amp; Disputes
          </CardHeader>
          <CardContent
            className="divide-y divide-[var(--border-subtle)] p-0 max-h-96 overflow-y-auto focus:outline-none focus:ring-2 focus:ring-indigo-500"
            tabIndex={0}
            role="region"
            aria-label="Moderation queue and disputes list"
          >
            {data.reports.length === 0 ? (
              <p className="p-6 text-xs text-[var(--text-muted)]">
                No moderation reports or disputes in queue.
              </p>
            ) : (
              data.reports.map((r) => (
                <div key={r.id} className="p-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <Badge tone="amber">{r.reason}</Badge>
                    <Badge tone="neutral">{r.status}</Badge>
                  </div>
                  <p className="text-[var(--text-primary)]">{r.description}</p>
                  <p className="text-[var(--text-muted)]">
                    By {r.reporter.name}
                    {r.targetItem ? ` · Item: ${r.targetItem.title}` : ""}
                  </p>
                  {r.status === "OPEN" ? (
                    <div className="flex gap-2 pt-1">
                      <Button
                        size="sm"
                        onClick={() => resolveReport(r.id, "RESOLVED")}
                      >
                        Resolve
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => resolveReport(r.id, "DISMISSED")}
                      >
                        Dismiss
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Category Management & System Health */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <FolderPlus className="h-4 w-4 text-indigo-400" />
            Category Management
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleCreateCategory} className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Input
                label="Category Name"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Keys & Badges"
              />
              <Input
                label="Slug"
                required
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                placeholder="keys-badges"
              />
              <div className="flex items-end">
                <Button type="submit" size="md" className="w-full">
                  Add Category
                </Button>
              </div>
            </form>
            {catError ? (
              <p role="alert" className="text-xs text-rose-400">
                {catError}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-2">
              {data.categories.map((cat) => (
                <Badge key={cat.id} tone="neutral">
                  {cat.name} ({cat._count.items})
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <Server className="h-4 w-4 text-emerald-400" />
            System Health &amp; Service Integrations
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            {health ? (
              <>
                <div className="flex items-center justify-between">
                  <span>PostgreSQL Database</span>
                  <Badge tone={health.services.database.healthy ? "emerald" : "rose"}>
                    {health.services.database.healthy
                      ? `Healthy (${health.services.database.latencyMs ?? 0}ms)`
                      : "Unhealthy"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Google Gemini AI ({health.services.geminiAI.provider})</span>
                  <Badge tone={health.services.geminiAI.configured ? "emerald" : "amber"}>
                    {health.services.geminiAI.configured ? "Configured" : "Not Configured"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Location &amp; Maps ({health.services.locationService.provider ?? "OpenStreetMap"})</span>
                  <Badge tone={health.services.locationService.configured ? "emerald" : "amber"}>
                    {health.services.locationService.configured ? "Active (Free)" : "Unavailable"}
                  </Badge>
                </div>
                <div className="flex items-center justify-between">
                  <span>Email Delivery (Resend)</span>
                  <Badge tone={health.services.email.configured ? "emerald" : "amber"}>
                    {health.services.email.configured ? "Configured" : "Dev Outbox"}
                  </Badge>
                </div>
              </>
            ) : (
              <p className="text-[var(--text-muted)]">Loading health status...</p>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Audit Logs */}
      <Card>
        <CardHeader className="flex items-center gap-2 text-sm font-semibold">
          <Activity className="h-4 w-4 text-cyan-400" />
          Recent System &amp; AI Agent Audit Logs
        </CardHeader>
        <CardContent
          className="divide-y divide-[var(--border-subtle)] p-0 max-h-80 overflow-y-auto focus:outline-none focus:ring-2 focus:ring-indigo-500"
          tabIndex={0}
          role="region"
          aria-label="System and AI agent audit logs"
        >
          {data.auditLogs.map((log) => (
            <div
              key={log.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
            >
              <div className="flex items-center gap-2">
                <Badge tone={log.actorType === "AI_AGENT" ? "cyan" : "neutral"}>
                  {log.actorType}
                </Badge>
                <span className="font-mono font-medium">{log.action}</span>
                <span className="text-[var(--text-muted)]">
                  ({log.entityType}:{log.entityId.slice(0, 8)})
                </span>
              </div>
              <span className="text-[var(--text-muted)]">
                {new Date(log.createdAt).toLocaleString()}
              </span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
