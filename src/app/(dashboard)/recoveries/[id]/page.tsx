"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarCheck,
  CheckCircle2,
  MessageSquare,
  Send,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Input } from "@/components/ui/Input";
import { motion } from "motion/react";

interface RecoveryDetail {
  id: string;
  status: string;
  claimantId: string;
  finderId: string;
  handoverLocation: string | null;
  handoverAt: string | null;
  handoverNotes: string | null;
  claimantConfirmedAt: string | null;
  finderConfirmedAt: string | null;
  lostItem: { id: string; title: string; locationDescription: string };
  foundItem: { id: string; title: string; locationDescription: string; storageInfo: string | null };
  claimant: { id: string; name: string };
  finder: { id: string; name: string };
  conversation: { id: string } | null;
}

interface ChatMessage {
  id: string;
  body: string;
  isSystem: boolean;
  createdAt: string;
  sender: { id: string; name: string };
}

export default function RecoveryDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [recovery, setRecovery] = useState<RecoveryDetail | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [handoverLocation, setHandoverLocation] = useState("");
  const [handoverAt, setHandoverAt] = useState("");
  const [handoverNotes, setHandoverNotes] = useState("");
  const [chatText, setChatText] = useState("");
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [sessRes, recRes] = await Promise.all([
        fetch("/api/v1/auth/session", { cache: "no-store" }),
        fetch(`/api/v1/recoveries/${params.id}`, { cache: "no-store" }),
      ]);
      if (recRes.status === 401) {
        router.push("/login");
        return;
      }
      if (!recRes.ok) throw new Error("Recovery request failed");
      if (!sessRes.ok) throw new Error("Session request failed");
      const sess = (await sessRes.json()) as { user?: { id: string } | null };
      const rec = (await recRes.json()) as { recovery: RecoveryDetail };
      setUserId(sess.user?.id ?? null);
      setRecovery(rec.recovery);
      setLoadError(null);
      setHandoverLocation(rec.recovery.handoverLocation ?? "");
      setHandoverNotes(rec.recovery.handoverNotes ?? "");

      if (rec.recovery.conversation?.id) {
        const msgRes = await fetch(
          `/api/v1/conversations/${rec.recovery.conversation.id}/messages`,
          { cache: "no-store" }
        );
        if (!msgRes.ok) throw new Error("Conversation request failed");
        const msgData = (await msgRes.json()) as {
          conversation: { messages: ChatMessage[] };
        };
        setMessages(msgData.conversation.messages ?? []);
      }
    } catch {
      setLoadError("Unable to load this recovery case. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [params.id, router]);

  useEffect(() => {
    void Promise.resolve().then(loadAll);
  }, [loadAll]);

  async function handleSchedule(e: React.FormEvent) {
    e.preventDefault();
    if (!handoverLocation || !handoverAt) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/recoveries/${params.id}/schedule`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          handoverLocation,
          handoverAt: new Date(handoverAt).toISOString(),
          handoverNotes: handoverNotes || undefined,
        }),
      });
      if (!res.ok) throw new Error("Schedule update failed");
      await loadAll();
    } catch {
      setActionError("Unable to update the handover schedule. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm() {
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/recoveries/${params.id}/confirm`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("Handover confirmation failed");
      await loadAll();
    } catch {
      setActionError("Unable to confirm this handover. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDispute() {
    const desc = window.prompt(
      "Describe the issue or dispute (minimum 10 characters):"
    );
    if (!desc || desc.trim().length < 10) return;
    setBusy(true);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/recoveries/${params.id}/dispute`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          reason: "OWNERSHIP_DISPUTE",
          description: desc.trim(),
        }),
      });
      if (!res.ok) throw new Error("Dispute request failed");
      await loadAll();
    } catch {
      setActionError("Unable to submit the dispute. Please retry.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!recovery?.conversation?.id || !chatText.trim()) return;
    setActionError(null);
    try {
      const res = await fetch(
        `/api/v1/conversations/${recovery.conversation.id}/messages`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ body: chatText.trim() }),
        }
      );
      if (!res.ok) throw new Error("Message send failed");
      setChatText("");
      await loadAll();
    } catch {
      setActionError("Unable to send your message. Please retry.");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (loadError || !recovery) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorNotice
          message={loadError ?? "This recovery case could not be found."}
          onRetry={
            loadError
              ? () => {
                  setLoading(true);
                  void loadAll();
                }
              : undefined
          }
        />
      </div>
    );
  }

  const isClaimant = userId === recovery.claimantId;
  const userConfirmed = isClaimant
    ? Boolean(recovery.claimantConfirmedAt)
    : Boolean(recovery.finderConfirmedAt);

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/recoveries"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Recoveries
        </Link>
        {recovery.status !== "DISPUTED" &&
        recovery.status !== "RECOVERY_COMPLETED" ? (
          <Button variant="ghost" size="sm" onClick={handleDispute}>
            <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
            Raise Dispute
          </Button>
        ) : null}
      </div>

      {actionError ? <ErrorNotice message={actionError} /> : null}

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      <Card>
        <CardContent className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-semibold">
              {recovery.lostItem.title} ↔ {recovery.foundItem.title}
            </h1>
            <Badge
              tone={
                recovery.status === "RECOVERY_COMPLETED"
                  ? "emerald"
                  : recovery.status === "DISPUTED"
                    ? "rose"
                    : "indigo"
              }
            >
              {recovery.status.replace(/_/g, " ")}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-4 text-xs text-[var(--text-secondary)] sm:grid-cols-2">
            <div>
              Claimant: <strong className="text-[var(--text-primary)]">{recovery.claimant.name}</strong>{" "}
              {recovery.claimantConfirmedAt ? "(Confirmed handover)" : "(Pending)"}
            </div>

            <div className="grid grid-cols-4 gap-2 pt-2" aria-label="Recovery progress">
              {[
                { label: "Verified", done: true },
                { label: "Scheduled", done: Boolean(recovery.handoverAt) },
                { label: "Confirmed", done: Boolean(recovery.claimantConfirmedAt || recovery.finderConfirmedAt) },
                { label: "Recovered", done: recovery.status === "RECOVERY_COMPLETED" },
              ].map((stage, index) => (
                <div key={stage.label} className="relative text-center">
                  {index < 3 ? <div className={`absolute left-1/2 top-2 h-px w-full ${stage.done ? "bg-emerald-400" : "bg-[var(--border-strong)]"}`} /> : null}
                  <div className={`relative mx-auto h-4 w-4 rounded-full border ${stage.done ? "border-emerald-400 bg-emerald-400 shadow-[0_0_16px_rgba(52,211,153,.35)]" : "border-[var(--border-strong)] bg-[var(--bg-surface)]"}`} />
                  <p className="mt-2 text-[10px] text-[var(--text-muted)]">{stage.label}</p>
                </div>
              ))}
            </div>
            <div>
              Finder: <strong className="text-[var(--text-primary)]">{recovery.finder.name}</strong>{" "}
              {recovery.finderConfirmedAt ? "(Confirmed handover)" : "(Pending)"}
            </div>
          </div>

          {recovery.status !== "RECOVERY_COMPLETED" &&
          recovery.status !== "CANCELLED" &&
          recovery.status !== "DISPUTED" &&
          !userConfirmed ? (
            <Button onClick={handleConfirm} loading={busy}>
              <CheckCircle2 className="h-4 w-4" />
              Confirm Item Handover Completed
            </Button>
          ) : null}
        </CardContent>
      </Card>
      </motion.div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Handover Scheduling */}
        <Card>
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <CalendarCheck className="h-4 w-4 text-indigo-400" />
            Handover Coordination
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSchedule} className="space-y-4">
              <Input
                label="Safe public handover location"
                required
                value={handoverLocation}
                onChange={(e) => setHandoverLocation(e.target.value)}
                placeholder="e.g., Central Police Precinct Lobby"
              />
              <Input
                label="Proposed date & time"
                type="datetime-local"
                required
                value={handoverAt}
                onChange={(e) => setHandoverAt(e.target.value)}
              />
              <Input
                label="Notes (optional)"
                value={handoverNotes}
                onChange={(e) => setHandoverNotes(e.target.value)}
                placeholder="e.g., Meet near the main security desk"
              />
              <Button
                type="submit"
                variant="secondary"
                loading={busy}
                disabled={recovery.status === "RECOVERY_COMPLETED"}
              >
                Schedule / Update Handover
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Secure Conversation */}
        <Card className="flex flex-col">
          <CardHeader className="flex items-center gap-2 text-sm font-semibold">
            <MessageSquare className="h-4 w-4 text-cyan-400" />
            Secure Case Conversation
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-between gap-4">
            <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
              {!recovery.conversation ? (
                <p className="text-xs text-[var(--text-muted)]">
                  Conversation unlocks once ownership verification is approved.
                </p>
              ) : messages.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">
                  No messages yet. Coordinate a safe public meeting spot below.
                </p>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-3 text-xs ${
                      msg.isSystem
                        ? "border border-indigo-500/20 bg-indigo-500/10 text-indigo-200"
                        : msg.sender.id === userId
                          ? "bg-indigo-600/20 border border-indigo-500/30 ml-6"
                          : "bg-[var(--bg-elevated)] border border-[var(--border-subtle)] mr-6"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] text-[var(--text-muted)] mb-1">
                      <span>{msg.isSystem ? "System" : msg.sender.name}</span>
                      <span>{new Date(msg.createdAt).toLocaleTimeString()}</span>
                    </div>
                    <p className="text-[var(--text-primary)]">{msg.body}</p>
                  </div>
                ))
              )}
            </div>

            {recovery.conversation ? (
              <form onSubmit={handleSendMessage} className="flex gap-2 pt-2 border-t border-[var(--border-subtle)]">
                <input
                  aria-label="Message input"
                  value={chatText}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 h-9 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <Button type="submit" size="sm" aria-label="Send message">
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
              </form>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
