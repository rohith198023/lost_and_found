"use client";

import React, { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";

const verificationPromises = new Map<string, Promise<boolean>>();

function verifyTokenOnce(token: string): Promise<boolean> {
  const existing = verificationPromises.get(token);
  if (existing) return existing;

  const promise = fetch("/api/v1/auth/verify-email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  })
    .then((res) => res.ok)
    .catch(() => false);

  verificationPromises.set(token, promise);
  return promise;
}

function VerifyEmailInner() {
  const params = useSearchParams();
  const token = params.get("token");
  const [verificationResult, setVerificationResult] = useState<{
    token: string;
    ok: boolean;
  } | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    verifyTokenOnce(token).then((ok) => {
      if (active) {
        setVerificationResult({ token, ok });
      }
    });
    return () => {
      active = false;
    };
  }, [token]);

  const status = !token
    ? "error"
    : verificationResult?.token === token
      ? verificationResult.ok
        ? "success"
        : "error"
      : "loading";

  return (
    <div className="mx-auto flex min-h-[calc(100vh-12rem)] max-w-md items-center px-4 py-12">
      <Card className="w-full">
        <CardContent className="p-8 text-center space-y-4">
          {status === "loading" ? (
            <p className="text-sm text-[var(--text-secondary)]">
              Verifying your email address...
            </p>
          ) : status === "success" ? (
            <>
              <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-400" />
              <h1 className="text-lg font-semibold">Email verified</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                Your email address is now confirmed.
              </p>
              <Link
                href="/dashboard"
                className="inline-block rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white"
              >
                Go to Dashboard
              </Link>
            </>
          ) : (
            <>
              <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
              <h1 className="text-lg font-semibold">Invalid verification link</h1>
              <p className="text-sm text-[var(--text-secondary)]">
                The token is missing, invalid, or expired.
              </p>
              <Link href="/login" className="text-sm text-indigo-400">
                Return to Sign in
              </Link>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div className="p-12 text-center text-sm">Loading...</div>}>
      <VerifyEmailInner />
    </Suspense>
  );
}
