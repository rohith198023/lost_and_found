import Link from "next/link";
import Image from "next/image";
import { connection } from "next/server";
import { CheckCircle2 } from "lucide-react";
import { prisma } from "@/lib/database/prisma";
import { Badge } from "@/components/ui/Badge";
import { Card, CardContent } from "@/components/ui/Card";
import { MotionNumber } from "@/components/ui/MotionNumber";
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
        where: {
          itemType: "LOST",
          status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] },
        },
        include: { category: true, images: true },
        orderBy: { createdAt: "desc" },
        take: 3,
      }),
      prisma.item.findMany({
        where: {
          itemType: "FOUND",
          status: { in: ["OPEN", "MATCHED", "VERIFICATION_PENDING"] },
        },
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

export async function LiveStatsGrid() {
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

export async function RecentActivitySection() {
  const recent = await getRecentActivity();
  if (!recent.connected) {
    return (
      <section
        aria-label="Recent public reports"
        className="border-b border-[var(--border-subtle)] bg-[var(--bg-primary)] py-10"
      >
        <p
          role="status"
          className="mx-auto max-w-7xl px-4 text-sm text-[var(--text-secondary)] sm:px-6 lg:px-8"
        >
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
            {
              title: "Recently found",
              items: recent.found,
              tone: "emerald" as const,
            },
          ].map((group) => (
            <div key={group.title} className="min-w-0">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-semibold tracking-tight">
                  {group.title}
                </h2>
                <Link href="/explore" className="text-xs font-medium text-[#9e98ff]">
                  View all
                </Link>
              </div>
              <div className="space-y-2.5">
                {group.items.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-5 text-xs text-[var(--text-muted)]">
                    No recent public reports.
                  </div>
                ) : (
                  group.items.map((item) => (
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
                        <p className="truncate text-sm font-semibold">
                          {item.title}
                        </p>
                        <p className="mt-1 truncate text-xs text-[var(--text-muted)]">
                          {item.category.name} · {item.locationDescription}
                        </p>
                      </div>
                      <Badge tone={group.tone} className="ml-auto shrink-0">
                        {item.status}
                      </Badge>
                    </Link>
                  ))
                )}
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
                <div
                  key={recovery.id}
                  className="rounded-xl border border-emerald-500/20 bg-emerald-500/[0.06] p-4"
                >
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                  <p className="mt-3 text-sm font-semibold">
                    {recovery.lostItem.title}
                  </p>
                  <p className="mt-1 text-xs text-[var(--text-muted)]">
                    Reunited with {recovery.foundItem.title}
                  </p>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
