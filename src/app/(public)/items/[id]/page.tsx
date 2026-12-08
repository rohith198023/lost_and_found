"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  Flag,
  Lock,
  MapPin,
  Sparkles,
  Tag,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { motion } from "motion/react";

interface ItemDetail {
  id: string;
  ownerId: string;
  ownerName: string;
  title: string;
  description: string;
  privateDetails?: string | null;
  itemType: "LOST" | "FOUND";
  categoryName: string;
  brand: string | null;
  model: string | null;
  color: string | null;
  distinguishingFeatures: string | null;
  status: string;
  eventAt: string;
  latitude: number | null;
  longitude: number | null;
  locationDescription: string;
  storageInfo: string | null;
  rewardAmount: number | null;
  aiSummary: string | null;
  images: Array<{ id: string; url: string; aiVisualSummary: string | null }>;
  attributes: Array<{ key: string; value: string; source: string }>;
}

export default function ItemDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [item, setItem] = useState<ItemDetail | null>(null);
  const [viewer, setViewer] = useState<{ id: string; role: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [matchStatus, setMatchStatus] = useState<string | null>(null);
  const [runningMatch, setRunningMatch] = useState(false);

  const loadItem = useCallback(async () => {
    try {
      const [itemRes, sessRes] = await Promise.all([
        fetch(`/api/v1/items/${params.id}`),
        fetch("/api/v1/auth/session", { cache: "no-store" }),
      ]);
      if (!itemRes.ok) {
        setItem(null);
        setLoadError(
          itemRes.status === 404
            ? "This report could not be found."
            : "Unable to load this report. Please try again."
        );
        return;
      }
      const itemData = (await itemRes.json()) as { item?: ItemDetail };
      const sessData = sessRes.ok
        ? ((await sessRes.json()) as {
            user?: { id: string; role: string } | null;
          })
        : null;
      setLoadError(null);
      setItem(itemData.item ?? null);
      setViewer(sessData?.user ?? null);
    } catch {
      setLoadError("Unable to load this report. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [params.id]);

  useEffect(() => {
    void Promise.resolve().then(loadItem);
  }, [loadItem]);

  async function handleCloseItem() {
    if (!item) return;
    const res = await fetch(`/api/v1/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "CLOSED" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { item: ItemDetail };
      setItem(data.item);
    }
  }

  async function handleDeleteItem() {
    if (!item || !window.confirm("Remove this report permanently?")) return;
    const res = await fetch(`/api/v1/items/${item.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/explore");
    }
  }

  async function handleRunMatching() {
    if (!item) return;
    setRunningMatch(true);
    setMatchStatus(null);
    try {
      const res = await fetch("/api/v1/matches/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId: item.id }),
      });
      const data = (await res.json()) as {
        matchesCreatedOrUpdated?: number;
        error?: { message: string };
      };
      if (!res.ok) {
        setMatchStatus(data.error?.message ?? "Sign in as the owner to run matching.");
      } else {
        setMatchStatus(
          `AI matching complete: ${data.matchesCreatedOrUpdated ?? 0} candidate matches evaluated.`
        );
      }
    } finally {
      setRunningMatch(false);
    }
  }

  async function handleFlag() {
    if (!item) return;
    const reason = window.prompt(
      "Why are you reporting this listing? (Enter at least 10 characters)"
    );
    if (!reason || reason.trim().length < 10) return;
    const res = await fetch("/api/v1/reports", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        targetItemId: item.id,
        reason: "SUSPICIOUS_LISTING",
        description: reason.trim(),
      }),
    });
    if (res.ok) {
      alert("Report submitted to moderators. Thank you.");
    } else {
      alert("Please sign in to submit a moderation report.");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-12">
        <div className="h-80 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (loadError || !item) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorNotice
          message={loadError ?? "This report could not be found."}
          onRetry={
            loadError?.includes("Please try again")
              ? () => {
                  setLoading(true);
                  void loadItem();
                }
              : undefined
          }
        />
      </div>
    );
  }

  if (!item) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-semibold">Item report not found</h1>
        <Link href="/explore" className="text-sm text-indigo-400">
          Back to Explore
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 space-y-6">
      <div className="flex items-center justify-between">
        <Link
          href="/explore"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Explore
        </Link>
        <Button variant="ghost" size="sm" onClick={handleFlag}>
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          Report Listing
        </Button>
      </div>

      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.42 }} className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 space-y-6">
          <Card>
            <CardContent className="p-6 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={item.itemType === "LOST" ? "rose" : "emerald"}>
                  {item.itemType}
                </Badge>
                <Badge tone="neutral">{item.categoryName}</Badge>
                <Badge tone="indigo">{item.status}</Badge>
              </div>

              <h1 className="text-2xl font-semibold text-[var(--text-primary)]">
                {item.title}
              </h1>

              <p className="text-sm leading-relaxed text-[var(--text-secondary)] whitespace-pre-line">
                {item.description}
              </p>

              {item.distinguishingFeatures ? (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 text-xs">
                  <span className="font-semibold text-[var(--text-primary)]">
                    Distinguishing features:{" "}
                  </span>
                  <span className="text-[var(--text-secondary)]">
                    {item.distinguishingFeatures}
                  </span>
                </div>
              ) : null}

              {item.privateDetails ? (
                <div className="rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-3.5 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold text-indigo-300">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Private Verification Notes (Visible only to you &amp; admins)
                  </div>
                  <p className="text-[var(--text-secondary)]">
                    {item.privateDetails}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          {item.images.length > 0 ? (
            <Card>
              <CardContent className="p-6 space-y-3">
                <h2 className="text-sm font-semibold">Uploaded Evidence</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {item.images.map((img) => (
                    <div
                      key={img.id}
                      className="overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
                    >
                      <Image
                        src={img.url}
                        alt={item.title}
                        width={800}
                        height={520}
                        unoptimized
                        className="h-52 w-full object-cover"
                      />
                      {img.aiVisualSummary ? (
                        <p className="p-2.5 text-xs text-[var(--text-secondary)] border-t border-[var(--border-subtle)]">
                          <span className="font-medium text-indigo-300">
                            AI Vision:{" "}
                          </span>
                          {img.aiVisualSummary}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-4">
          <Card>
            <CardContent className="p-5 space-y-4 text-sm">
              <h2 className="text-sm font-semibold">Metadata &amp; Location</h2>
              <div className="space-y-2.5 text-xs text-[var(--text-secondary)]">
                <div className="flex items-start gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <span>{item.locationDescription}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                  <span>{new Date(item.eventAt).toLocaleString()}</span>
                </div>
                {item.brand || item.model || item.color ? (
                  <div className="flex items-center gap-2">
                    <Tag className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                    <span>
                      {[item.brand, item.model, item.color]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </div>
                ) : null}
              </div>

              {item.storageInfo ? (
                <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs">
                  <span className="font-semibold">Collection info: </span>
                  {item.storageInfo}
                </div>
              ) : null}

              {item.rewardAmount ? (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-300 font-medium">
                  Offered Reward: ${item.rewardAmount}
                </div>
              ) : null}

              <div className="pt-2 space-y-2">
                {viewer && (viewer.id === item.ownerId || viewer.role === "ADMIN") ? (
                  <>
                    <Button
                      onClick={handleRunMatching}
                      loading={runningMatch}
                      className="w-full"
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Run AI Matching
                    </Button>
                    <div className="grid grid-cols-2 gap-2">
                      {item.status === "OPEN" ? (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={handleCloseItem}
                        >
                          Close Report
                        </Button>
                      ) : null}
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={handleDeleteItem}
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    </div>
                  </>
                ) : (
                  <Link
                    href={item.itemType === "FOUND" ? "/report/lost" : "/report/found"}
                    className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    {item.itemType === "FOUND"
                      ? "Report Your Lost Item to Match"
                      : "Report Found Item to Match"}
                  </Link>
                )}
                {matchStatus ? (
                  <p role="status" className="text-xs text-indigo-300">
                    {matchStatus}
                  </p>
                ) : null}
                <Link
                  href="/matches"
                  className="block text-center text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] pt-1"
                >
                  View Matches in Matching Center →
                </Link>
              </div>
            </CardContent>
          </Card>

          {item.aiSummary || item.attributes.length > 0 ? (
            <Card>
              <CardContent className="p-5 space-y-3">
                <h2 className="text-sm font-semibold flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-indigo-400" />
                  AI Extracted Intelligence
                </h2>
                {item.aiSummary ? (
                  <p className="text-xs text-[var(--text-secondary)]">
                    {item.aiSummary}
                  </p>
                ) : null}
                <div className="flex flex-wrap gap-1.5">
                  {item.attributes.map((attr, idx) => (
                    <Badge key={`${attr.key}-${idx}`} tone="neutral">
                      {attr.key}: {attr.value}
                    </Badge>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </motion.div>
    </div>
  );
}
