"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { motion } from "motion/react";

interface Notif {
  id: string;
  type: string;
  title: string;
  message: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

export default function NotificationsPage() {
  const router = useRouter();
  const [list, setList] = useState<Notif[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/notifications", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error("Notification request failed");
      const data = (await res.json()) as {
        notifications: Notif[];
        unreadCount: number;
      };
      setLoadError(null);
      setList(data.notifications ?? []);
      setUnreadCount(data.unreadCount ?? 0);
    } catch {
      setLoadError("Unable to load notifications. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function markAllRead() {
    setActionError(null);
    try {
      const res = await fetch("/api/v1/notifications", { method: "POST" });
      if (!res.ok) throw new Error("Mark all read failed");
      await load();
    } catch {
      setActionError("Unable to mark notifications as read. Please retry.");
    }
  }

  async function markOneRead(id: string) {
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/notifications/${id}`, { method: "PATCH" });
      if (!res.ok) throw new Error("Mark notification read failed");
      setList((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      setActionError("Unable to update this notification. Please retry.");
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">Activity inbox</p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em]">
            Notifications
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {unreadCount} unread alert{unreadCount === 1 ? "" : "s"}.
          </p>
        </div>
        {unreadCount > 0 ? (
          <Button variant="outline" size="sm" onClick={markAllRead}>
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read
          </Button>
        ) : null}
      </div>

      {actionError ? <ErrorNotice message={actionError} /> : null}

      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      ) : loadError ? (
        <ErrorNotice
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void load();
          }}
        />
      ) : list.length === 0 ? (
        <EmptyState
          icon={Bell}
          title="You're all caught up"
          description="Match alerts, verification requests, and handover updates will appear here."
        />
      ) : (
        <div className="space-y-3">
          {list.map((n, index) => (
            <motion.div key={n.id} initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.35, delay: index * 0.04 }}>
            <Card
              key={n.id}
              className={n.isRead ? "opacity-75" : "border-indigo-500/40"}
            >
              <CardContent className="p-4 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    {!n.isRead ? <Badge tone="indigo">New</Badge> : null}
                    <span className="text-sm font-semibold">{n.title}</span>
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {n.message}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)]">
                    {new Date(n.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {n.linkUrl ? (
                    <Link
                      href={n.linkUrl}
                      onClick={() => !n.isRead && markOneRead(n.id)}
                      className="rounded-md bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium hover:bg-[var(--bg-subtle)]"
                    >
                      Open
                    </Link>
                  ) : null}
                  {!n.isRead ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => markOneRead(n.id)}
                    >
                      Mark read
                    </Button>
                  ) : null}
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
