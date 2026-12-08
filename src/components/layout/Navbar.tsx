"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Compass,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  Search,
  Shield,
  Sparkles,
  Sun,
  User,
  X,
} from "lucide-react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";

interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: "USER" | "ADMIN";
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<SessionUser | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");

  useEffect(() => {
    const saved =
      typeof window !== "undefined"
        ? (localStorage.getItem("lf_theme") as "dark" | "light" | null)
        : null;
    if (saved === "light" || saved === "dark") {
      document.documentElement.setAttribute("data-theme", saved);
      queueMicrotask(() => setTheme(saved));
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const res = await fetch("/api/v1/auth/session", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { user: SessionUser | null };
        if (active) {
          setUser(data.user);
        }
        if (data.user) {
          const notifRes = await fetch("/api/v1/notifications", {
            cache: "no-store",
          });
          if (notifRes.ok && active) {
            const notifData = (await notifRes.json()) as {
              unreadCount: number;
            };
            setUnreadCount(notifData.unreadCount ?? 0);
          }
        }
      } catch {
        // Ignore transient network errors
      }
    }
    void loadSession();
    return () => {
      active = false;
    };
  }, [pathname]);

  function toggleTheme() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("lf_theme", next);
  }

  async function handleLogout() {
    await fetch("/api/v1/auth/logout", { method: "POST" });
    setUser(null);
    setUnreadCount(0);
    router.push("/");
    router.refresh();
  }

  const navLinks = [
    { href: "/explore", label: "Explore", icon: Search },
    ...(user
      ? [
          { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
          { href: "/matches", label: "AI Matches", icon: Sparkles },
          { href: "/verifications", label: "Verifications", icon: Shield },
          { href: "/recoveries", label: "Recoveries", icon: Compass },
        ]
      : []),
    ...(user?.role === "ADMIN"
      ? [{ href: "/admin", label: "Admin", icon: Shield }]
      : []),
  ];

  return (
    <MotionConfig reducedMotion="user">
    <header className="sticky top-0 z-40 border-b border-[var(--border-subtle)] bg-[var(--bg-primary)]/85 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 whitespace-nowrap text-sm font-semibold tracking-tight text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md px-1 py-1"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#938cf7]/30 bg-[#7167f0] text-white shadow-[0_8px_20px_rgba(113,103,240,.22)]">
              <Compass className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="hidden sm:inline">Lost &amp; Found Detective</span>
            <span className="sm:hidden">L&amp;F Detective</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden lg:flex items-center gap-1">
            {navLinks.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition-colors ${
                    active
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]/60"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="active-nav"
                      aria-hidden="true"
                      className="absolute inset-0 rounded-lg bg-[var(--bg-elevated)]"
                      transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    />
                  ) : null}
                  <item.icon className="relative z-10 h-3.5 w-3.5" aria-hidden="true" />
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Link
            href="/report/lost"
            className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
          >
            <PlusCircle className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
            Report Lost
          </Link>
          <Link
            href="/report/found"
            className="hidden sm:inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 transition-colors"
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Report Found
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={theme}
                initial={{ opacity: 0, rotate: -35, scale: 0.75 }}
                animate={{ opacity: 1, rotate: 0, scale: 1 }}
                exit={{ opacity: 0, rotate: 35, scale: 0.75 }}
                transition={{ duration: 0.18 }}
                className="flex"
              >
                {theme === "dark" ? (
                  <Sun className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Moon className="h-4 w-4" aria-hidden="true" />
                )}
              </motion.span>
            </AnimatePresence>
          </button>

          {user ? (
            <>
              <Link
                href="/notifications"
                aria-label={`Notifications (${unreadCount} unread)`}
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Bell className="h-4 w-4" aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-500 px-1 text-[10px] font-bold text-white tabular-nums">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </Link>
              <Link
                href="/profile"
                aria-label="Profile and settings"
                className="hidden sm:flex h-9 items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
              >
                <User className="h-3.5 w-3.5 text-[var(--text-secondary)]" aria-hidden="true" />
                <span className="max-w-[100px] truncate">{user.name}</span>
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-rose-400 cursor-pointer"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </>
          ) : (
            <div className="hidden sm:flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
              >
                Get Started
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav-menu"
            aria-label="Toggle navigation menu"
            className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] cursor-pointer"
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <AnimatePresence initial={false}>
      {mobileOpen ? (
        <motion.div
          key="mobile-menu"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: "auto" }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="overflow-hidden"
        >
        <div
          id="mobile-nav-menu"
          className="lg:hidden border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-4 space-y-2"
        >
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
            >
              <item.icon className="h-4 w-4 text-[var(--text-secondary)]" />
              {item.label}
            </Link>
          ))}
          <div className="grid grid-cols-2 gap-2 pt-2">
            <Link
              href="/report/lost"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-2 text-xs font-medium"
            >
              Report Lost
            </Link>
            <Link
              href="/report/found"
              onClick={() => setMobileOpen(false)}
              className="flex items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-medium text-white"
            >
              Report Found
            </Link>
          </div>
          {user ? (
            <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)]">
              <Link
                href="/profile"
                onClick={() => setMobileOpen(false)}
                className="text-sm font-medium text-[var(--text-primary)]"
              >
                {user.name} (Settings)
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="text-sm font-medium text-rose-400 cursor-pointer"
              >
                Sign out
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2 pt-2 border-t border-[var(--border-subtle)]">
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-lg border border-[var(--border-subtle)] py-2 text-sm font-medium"
              >
                Sign in
              </Link>
              <Link
                href="/register"
                onClick={() => setMobileOpen(false)}
                className="flex-1 text-center rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white"
              >
                Register
              </Link>
            </div>
          )}
        </div>
        </motion.div>
      ) : null}
      </AnimatePresence>
    </header>
    </MotionConfig>
  );
}
