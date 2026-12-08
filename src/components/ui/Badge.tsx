import React from "react";

export type BadgeTone =
  | "neutral"
  | "indigo"
  | "cyan"
  | "emerald"
  | "amber"
  | "rose";

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral:
    "bg-[var(--bg-elevated)] text-[var(--text-secondary)] border-[var(--border-subtle)]",
  indigo: "bg-indigo-500/15 text-[#c7d2fe] border-indigo-500/30",
  cyan: "bg-cyan-500/15 text-[#a5f3fc] border-cyan-500/30",
  emerald: "bg-emerald-500/15 text-[#a7f3d0] border-emerald-500/30",
  amber: "bg-amber-500/15 text-[#fde68a] border-amber-500/30",
  rose: "bg-rose-500/15 text-[#fecdd3] border-rose-500/30",
};

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {children}
    </span>
  );
}
