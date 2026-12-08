"use client";

import Image from "next/image";
import { AnimatePresence, motion } from "motion/react";
import { MapPin, Sparkles } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { MotionNumber } from "@/components/ui/MotionNumber";

const examples = [
  {
    id: "headphones",
    label: "Headphones",
    lostImage: "/images/demo/headphones-lost.webp",
    foundImage: "/images/demo/headphones-found.webp",
    lostAlt: "Illustrative black headphones on a yellow background",
    foundAlt: "Illustrative black headphones on a light desk",
    confidence: 92,
    image: 94,
    location: 89,
    attributes: 91,
  },
  {
    id: "backpack",
    label: "Backpack",
    lostImage: "/images/demo/backpack.webp",
    foundImage: "/images/demo/backpack.webp",
    lostAlt: "Illustrative dark backpack",
    foundAlt: "Illustrative dark backpack shown as a comparison example",
    confidence: 87,
    image: 91,
    location: 82,
    attributes: 88,
  },
  {
    id: "watch",
    label: "Watch",
    lostImage: "/images/demo/watch.webp",
    foundImage: "/images/demo/watch-found.webp",
    lostAlt: "Illustrative wristwatch",
    foundAlt: "Illustrative wristwatch shown as a comparison example",
    confidence: 84,
    image: 88,
    location: 80,
    attributes: 85,
  },
] as const;

export function MatchShowcase() {
  const [selectedId, setSelectedId] = useState<(typeof examples)[number]["id"]>(
    "headphones"
  );
  const example = examples.find((item) => item.id === selectedId) ?? examples[0];

  const signals = [
    { label: "Visual", value: example.image },
    { label: "Location", value: example.location },
    { label: "Attributes", value: example.attributes },
  ];

  return (
    <div className="panel-glow relative overflow-hidden rounded-[22px] border border-[var(--border-strong)] bg-[var(--bg-surface)]">
      <div
        aria-hidden="true"
        className="scan-beam pointer-events-none absolute inset-x-0 top-[108px] z-10 h-px bg-gradient-to-r from-transparent via-[#a7a0ff] to-transparent shadow-[0_0_16px_rgba(113,103,240,.8)]"
      />
      <div className="flex h-12 items-center justify-between border-b border-[var(--border-subtle)] px-4">
        <div className="flex items-center gap-2" aria-hidden="true">
          <span className="h-2.5 w-2.5 rounded-full bg-rose-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
        </div>
        <Badge tone="emerald" className="text-[10px]">
          Sample match preview
        </Badge>
      </div>

      <div className="p-5 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-medium text-[var(--text-secondary)]">
            Explore an illustrative comparison
          </p>
          <div className="flex gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-1">
            {examples.map((item) => (
              <motion.button
                key={item.id}
                type="button"
                aria-pressed={selectedId === item.id}
                onClick={() => setSelectedId(item.id)}
                whileHover={{ scale: 1.04 }}
                whileTap={{ scale: 0.94 }}
                className={`rounded-lg px-2.5 py-1.5 text-[10px] font-medium transition-colors ${
                  selectedId === item.id
                    ? "bg-[#7167f0] text-white shadow-[0_4px_14px_rgba(113,103,240,.3)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {item.label}
              </motion.button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-3">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${example.id}-lost`}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.24 }}
              className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              <Image
                src={example.lostImage}
                alt={example.lostAlt}
                fill
                priority
                sizes="(max-width: 1024px) 42vw, 22vw"
                className="object-cover transition-transform duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/5" />
              <span className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-md">
                Lost report
              </span>
            </motion.div>
          </AnimatePresence>

          <div className="relative z-10">
            <div className="match-orbit signal-pulse flex h-10 w-10 items-center justify-center rounded-full border border-[#7167f0]/40 bg-[var(--bg-surface)]">
              <Sparkles className="relative z-10 h-4 w-4 text-[#b8b2ff]" />
              <span aria-hidden="true" className="match-orbit-path">
                <span className="match-orbit-dot" />
              </span>
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={`${example.id}-found`}
              initial={{ opacity: 0, y: 8, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6, scale: 0.98 }}
              transition={{ duration: 0.24, delay: 0.04 }}
              className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)]"
            >
              <Image
                src={example.foundImage}
                alt={example.foundAlt}
                fill
                sizes="(max-width: 1024px) 42vw, 22vw"
                className="object-cover transition-transform duration-700 group-hover:scale-110"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/5" />
              <span className="absolute bottom-3 left-3 rounded-full border border-white/15 bg-black/45 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur-md">
                Found report
              </span>
            </motion.div>
          </AnimatePresence>
        </div>

        <motion.div
          layout
          className="mt-5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4"
        >
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-xs text-[var(--text-muted)]">
                Illustrative confidence
              </p>
              <p className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                <MotionNumber value={example.confidence} />%
              </p>
            </div>
            <Badge tone="emerald">
              <Sparkles className="h-3 w-3" aria-hidden="true" />
              Potential match
            </Badge>
          </div>
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
            <motion.div
              initial={false}
              animate={{ width: `${example.confidence}%` }}
              transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
              className="h-full rounded-full bg-gradient-to-r from-[#7167f0] to-[#25b8aa]"
            />
          </div>
        </motion.div>

        <div className="mt-3 grid grid-cols-3 gap-2">
          {signals.map((signal, index) => (
            <motion.div
              key={signal.label}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.06, duration: 0.25 }}
              className="rounded-lg border border-[var(--border-subtle)] px-2 py-2 text-center text-[10px] text-[var(--text-secondary)]"
            >
              <span className="block text-[var(--text-muted)]">{signal.label}</span>
              <span className="mt-0.5 block font-semibold tabular-nums">
                {signal.value}%
              </span>
            </motion.div>
          ))}
        </div>
        <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
          <MapPin className="h-3 w-3" aria-hidden="true" />
          Sample imagery and scores · not live listings
        </p>
      </div>
    </div>
  );
}
