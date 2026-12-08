import Link from "next/link";
import { Compass, ShieldCheck } from "lucide-react";

export function Footer() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 md:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
              <Compass className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              Lost &amp; Found Detective
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
              Enterprise-grade AI recovery platform powered by Google Gemini
              multimodal intelligence, geographic proximity, and auditable
              ownership verification.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Platform
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
              <li>
                <Link href="/explore" className="hover:text-[var(--text-primary)]">
                  Explore Reports
                </Link>
              </li>
              <li>
                <Link href="/report/lost" className="hover:text-[var(--text-primary)]">
                  Report Lost Item
                </Link>
              </li>
              <li>
                <Link href="/report/found" className="hover:text-[var(--text-primary)]">
                  Report Found Item
                </Link>
              </li>
              <li>
                <Link href="/dashboard" className="hover:text-[var(--text-primary)]">
                  Recovery Dashboard
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Trust &amp; Safety
            </h3>
            <ul className="mt-3 space-y-2 text-sm text-[var(--text-secondary)]">
              <li>
                <Link href="/#how-it-works" className="hover:text-[var(--text-primary)]">
                  How AI Matching Works
                </Link>
              </li>
              <li>
                <Link href="/#trust-safety" className="hover:text-[var(--text-primary)]">
                  Privacy &amp; Verification
                </Link>
              </li>
              <li>
                <Link href="/#faq" className="hover:text-[var(--text-primary)]">
                  FAQ &amp; Support
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Security Standard
            </h3>
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-xs text-[var(--text-secondary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" aria-hidden="true" />
              <span>
                Private identifying attributes are never exposed publicly and are
                solely used for ownership verification.
              </span>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-6 text-xs text-[var(--text-muted)] sm:flex-row">
          <p>© 2026 The Lost &amp; Found Detective. All rights reserved.</p>
          <p>Built with Next.js, PostgreSQL, Prisma &amp; Google Gemini</p>
        </div>
      </div>
    </footer>
  );
}
