"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [devToken, setDevToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as {
        message?: string;
        devResetToken?: string;
      };
      setMessage(
        data.message ??
          "If an account exists, reset instructions have been sent."
      );
      if (data.devResetToken) setDevToken(data.devResetToken);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardContent className="p-6 sm:p-8 space-y-5">
          <h1 className="text-xl font-semibold">Reset your password</h1>
          {message ? (
            <div role="status" className="space-y-3 rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-4 text-xs text-indigo-200">
              <p>{message}</p>
              {devToken ? (
                <Link
                  href={`/reset-password?token=${devToken}`}
                  className="inline-block rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white"
                >
                  Continue to Reset Password
                </Link>
              ) : null}
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <Input
                label="Email address"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
              <Button type="submit" loading={loading} className="w-full">
                Send reset link
              </Button>
            </form>
          )}
          <p className="text-center text-xs text-[var(--text-secondary)]">
            <Link href="/login" className="text-indigo-400 hover:text-indigo-300">
              Back to Sign in
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
