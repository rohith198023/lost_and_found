"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Shield, XCircle } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { motion } from "motion/react";

interface VerificationItem {
  id: string;
  claimantId: string;
  finderId: string;
  status: string;
  aiRecommendation: string | null;
  aiReasoning: string | null;
  aiConfidence: number | null;
  match: {
    id: string;
    confidenceScore: number;
    lostItem: { id: string; title: string };
    foundItem: { id: string; title: string };
  };
  questions: Array<{
    id: string;
    questionText: string;
    category: string | null;
    orderIndex: number;
  }>;
  answers: Array<{
    id: string;
    questionId: string;
    answerText: string;
    aiAssessmentScore: number | null;
    aiAssessmentNotes: string | null;
  }>;
}

export default function VerificationsPage() {
  const router = useRouter();
  const [userId, setUserId] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>("USER");
  const [list, setList] = useState<VerificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [sessRes, verRes] = await Promise.all([
        fetch("/api/v1/auth/session", { cache: "no-store" }),
        fetch("/api/v1/verifications", { cache: "no-store" }),
      ]);
      if (verRes.status === 401) {
        router.push("/login");
        return;
      }
      if (!sessRes.ok || !verRes.ok) {
        throw new Error("Verification request failed");
      }
      const sess = (await sessRes.json()) as {
        user?: { id: string; role: string } | null;
      };
      const ver = (await verRes.json()) as {
        verifications?: VerificationItem[];
      };
      setUserId(sess.user?.id ?? null);
      setUserRole(sess.user?.role ?? "USER");
      setLoadError(null);
      setList(ver.verifications ?? []);
    } catch {
      setLoadError("Unable to load ownership verifications. Please retry.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(load);
  }, [load]);

  async function handleSubmitAnswers(vr: VerificationItem) {
    setBusyId(vr.id);
    setActionError(null);
    try {
      const answers = vr.questions.map((q) => ({
        questionId: q.id,
        answerText: draftAnswers[q.id]?.trim() || "No additional detail",
      }));
      const res = await fetch(`/api/v1/verifications/${vr.id}/answers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answers }),
      });
      if (!res.ok) throw new Error("Answer submission failed");
      await load();
    } catch {
      setActionError("Unable to submit verification answers. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleReview(
    vrId: string,
    decision: "APPROVED" | "REJECTED" | "ESCALATED"
  ) {
    setBusyId(vrId);
    setActionError(null);
    try {
      const res = await fetch(`/api/v1/verifications/${vrId}/review`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) throw new Error("Verification review failed");
      await load();
    } catch {
      setActionError("Unable to submit this ownership decision. Please retry.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div>
        <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">Protected ownership review</p>
        <h1 className="text-3xl font-semibold tracking-[-0.03em]">
          Ownership Verification Center
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          AI-assisted verification challenges protect finders and confirm
          rightful ownership before handover.
        </p>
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
          icon={Shield}
          title="No verification requests"
          description="Initiate ownership verification from any potential match in the AI Matching Center."
          action={
            <Link
              href="/matches"
              className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
            >
              Go to AI Matches
            </Link>
          }
        />
      ) : (
        <div className="space-y-5">
          {list.map((vr, index) => {
            const isClaimant = userId === vr.claimantId;
            const canReview = userId === vr.finderId || userRole === "ADMIN";
            const awaitingAnswers =
              vr.status === "AWAITING_ANSWERS" ||
              vr.status === "PENDING_QUESTIONS";

            return (
              <motion.div key={vr.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42, delay: index * 0.06 }}>
              <Card>
                <CardContent className="p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold">
                        {vr.match.lostItem.title} ↔ {vr.match.foundItem.title}
                      </p>
                      <p className="text-xs text-[var(--text-muted)]">
                        Match confidence: {vr.match.confidenceScore.toFixed(1)}%
                      </p>
                    </div>
                    <Badge
                      tone={
                        vr.status === "APPROVED"
                          ? "emerald"
                          : vr.status === "REJECTED"
                            ? "rose"
                            : vr.status === "ESCALATED"
                              ? "amber"
                              : "indigo"
                      }
                    >
                      {vr.status.replace(/_/g, " ")}
                    </Badge>
                  </div>

                  {/* Questions & Answers */}
                  <div className="space-y-4">
                    {vr.questions.map((q, idx) => {
                      const existingAns = vr.answers.find(
                        (a) => a.questionId === q.id
                      );
                      return (
                        <div
                          key={q.id}
                          className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 space-y-2"
                        >
                          <p className="text-xs font-semibold text-[var(--text-primary)]">
                            Q{idx + 1}. {q.questionText}
                          </p>
                          {existingAns ? (
                            <div className="space-y-1">
                              <p className="text-sm text-[var(--text-secondary)]">
                                Answer: {existingAns.answerText}
                              </p>
                              {existingAns.aiAssessmentNotes ? (
                                <p className="text-xs text-indigo-300">
                                  AI Note: {existingAns.aiAssessmentNotes}
                                </p>
                              ) : null}
                            </div>
                          ) : isClaimant && awaitingAnswers ? (
                            <textarea
                              rows={2}
                              aria-label={`Answer to question ${idx + 1}`}
                              value={draftAnswers[q.id] ?? ""}
                              onChange={(e) =>
                                setDraftAnswers((prev) => ({
                                  ...prev,
                                  [q.id]: e.target.value,
                                }))
                              }
                              placeholder="Enter your answer..."
                              className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-2.5 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            />
                          ) : (
                            <p className="text-xs text-[var(--text-muted)]">
                              Awaiting claimant response...
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {vr.aiReasoning ? (
                    <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3.5 text-xs space-y-1">
                      <p className="font-semibold text-indigo-300">
                        AI Assessment: {vr.aiRecommendation} (
                        {vr.aiConfidence !== null
                          ? `${Math.round(vr.aiConfidence * 100)}%`
                          : "N/A"}
                        )
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        {vr.aiReasoning}
                      </p>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2">
                    {isClaimant && awaitingAnswers ? (
                      <Button
                        loading={busyId === vr.id}
                        onClick={() => handleSubmitAnswers(vr)}
                      >
                        Submit Verification Answers
                      </Button>
                    ) : null}

                    {canReview &&
                    vr.status !== "APPROVED" &&
                    vr.status !== "REJECTED" &&
                    !awaitingAnswers ? (
                      <>
                        <Button
                          size="sm"
                          loading={busyId === vr.id}
                          onClick={() => handleReview(vr.id, "APPROVED")}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Approve Ownership
                        </Button>
                        <Button
                          size="sm"
                          variant="danger"
                          disabled={busyId === vr.id}
                          onClick={() => handleReview(vr.id, "REJECTED")}
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Reject
                        </Button>
                        {userRole !== "ADMIN" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyId === vr.id}
                            onClick={() => handleReview(vr.id, "ESCALATED")}
                          >
                            Escalate to Admin
                          </Button>
                        ) : null}
                      </>
                    ) : null}

                    {vr.status === "APPROVED" ? (
                      <Link
                        href="/recoveries"
                        className="rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-500"
                      >
                        Coordinate Handover in Recovery Center →
                      </Link>
                    ) : null}
                  </div>
                </CardContent>
              </Card>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
