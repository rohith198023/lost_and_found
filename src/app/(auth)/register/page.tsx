"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, CheckCircle2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { motion } from "motion/react";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, password }),
      });
      const data = (await res.json()) as {
        error?: { message: string; details?: Array<{ message: string }> };
        devVerificationToken?: string;
      };
      if (!res.ok) {
        const detail = data.error?.details?.[0]?.message;
        setError(detail ?? data.error?.message ?? "Registration failed.");
        return;
      }
      if (data.devVerificationToken) {
        setDevToken(data.devVerificationToken);
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch {
      setError("Network error during registration.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md items-center px-4 py-12">
      <motion.div initial={{ opacity: 0, y: 14, scale: 0.99 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.45 }} className="w-full">
      <Card className="w-full">
        <CardContent className="p-6 sm:p-8 space-y-6">
          <div className="space-y-1.5">
            <h1 className="text-xl font-semibold text-[var(--text-primary)]">
              Create your account
            </h1>
            <p className="text-sm text-[var(--text-secondary)]">
              Report lost or found items and track AI-powered recovery.
            </p>
          </div>

          {error ? (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          ) : null}

          {devToken ? (
            <div
              role="status"
              className="space-y-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-200"
            >
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Account created!
              </div>
              <p>
                Local email delivery is not configured. Verify your email or
                proceed directly to your dashboard:
              </p>
              <div className="flex flex-wrap gap-2">
                <Link
                  href={`/verify-email?token=${devToken}`}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                >
                  Verify Email
                </Link>
                <Link
                  href="/dashboard"
                  className="rounded-md border border-emerald-400/40 px-3 py-1.5 font-medium"
                >
                  Go to Dashboard
                </Link>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Full name"
                name="name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Alex Rivera"
              />
              <Input
                label="Email address"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
              <Input
                label="Password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint="Min 8 chars, including uppercase, lowercase, and a number."
                placeholder="••••••••"
              />
              <Button type="submit" loading={loading} className="w-full">
                <UserPlus className="h-4 w-4" aria-hidden="true" />
                Create account
              </Button>
            </form>
          )}

          <p className="text-center text-xs text-[var(--text-secondary)]">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-medium text-indigo-400 hover:text-indigo-300"
            >
              Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
      </motion.div>
    </div>
  );
}
