"use client";

import React, { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";

function ResetPasswordForm() {
  const params = useSearchParams();
  const [token, setToken] = useState(params.get("token") ?? "");
  const [password, setPassword] = useState("");
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/v1/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password }),
      });
      const data = (await res.json()) as { error?: { message: string } };
      if (!res.ok) {
        setError(data.error?.message ?? "Failed to reset password.");
        return;
      }
      setDone(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardContent className="p-6 sm:p-8 space-y-5">
          <h1 className="text-xl font-semibold">Set new password</h1>
          {done ? (
            <div role="status" className="space-y-3 text-sm text-emerald-300">
              <p>Your password has been updated and old sessions invalidated.</p>
              <Link
                href="/login"
                className="inline-block rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
              >
                Sign in with new password
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {error ? (
                <p role="alert" className="text-xs text-rose-400">
                  {error}
                </p>
              ) : null}
              <Input
                id="reset-token"
                name="reset-token"
                label="Reset token"
                required
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <Input
                id="new-password"
                name="new-password"
                label="New password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint="Min 8 chars, uppercase, lowercase, and number."
              />
              <Button type="submit" loading={loading} className="w-full">
                Update password
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading...</div>}>
      <ResetPasswordForm />
    </Suspense>
  );
}
