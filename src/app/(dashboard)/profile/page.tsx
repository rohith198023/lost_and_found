"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { Input } from "@/components/ui/Input";
import { motion } from "motion/react";

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("USER");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [bio, setBio] = useState("");
  const [notifyInApp, setNotifyInApp] = useState(true);
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [showApproximateLocation, setShowApproximateLocation] = useState(true);

  const loadProfile = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/users/me", { cache: "no-store" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) throw new Error("Profile request failed");
      const data = (await res.json()) as {
        user?: {
          name: string;
          email: string;
          role: string;
          profile?: {
            city: string | null;
            phone: string | null;
            bio: string | null;
            notifyInApp: boolean;
            notifyEmail: boolean;
            showApproximateLocation: boolean;
          } | null;
        };
      };
      if (!data.user) throw new Error("Profile is missing");
      setLoadError(null);
      setName(data.user.name);
      setEmail(data.user.email);
      setRole(data.user.role);
      setCity(data.user.profile?.city ?? "");
      setPhone(data.user.profile?.phone ?? "");
      setBio(data.user.profile?.bio ?? "");
      setNotifyInApp(data.user.profile?.notifyInApp ?? true);
      setNotifyEmail(data.user.profile?.notifyEmail ?? true);
      setShowApproximateLocation(
        data.user.profile?.showApproximateLocation ?? true
      );
    } catch {
      setLoadError("Unable to load your profile. Please try again.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void Promise.resolve().then(loadProfile);
  }, [loadProfile]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    setActionError(null);
    try {
      const res = await fetch("/api/v1/users/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          city: city || null,
          phone: phone || null,
          bio: bio || null,
          notifyInApp,
          notifyEmail,
          showApproximateLocation,
        }),
      });
      if (!res.ok) throw new Error("Profile update failed");
      setSavedMsg("Profile and preferences saved. Profile updated.");
    } catch {
      setActionError("Unable to save your profile. Please review and retry.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteAccount() {
    if (
      !window.confirm(
        "Are you sure you want to permanently delete your account? This cannot be undone."
      )
    ) {
      return;
    }
    setActionError(null);
    try {
      const res = await fetch("/api/v1/users/me", { method: "DELETE" });
      if (!res.ok) throw new Error("Account deletion failed");
      router.push("/");
      router.refresh();
    } catch {
      setActionError("Unable to delete your account. Please try again.");
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <div className="h-72 animate-pulse rounded-xl bg-[var(--bg-surface)]" />
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10">
        <ErrorNotice
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void loadProfile();
          }}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 space-y-6">
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="overflow-hidden rounded-[20px] border border-[var(--border-subtle)] bg-[linear-gradient(135deg,var(--bg-surface),var(--bg-elevated))] p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-[#7167f0]/30 bg-[#7167f0]/15 text-lg font-semibold text-[#b7b2ff]">
            {name.trim().slice(0, 1).toUpperCase() || "U"}
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-semibold">{name || "User profile"}</p>
            <p className="truncate text-xs text-[var(--text-muted)]">{email}</p>
          </div>
          <Badge tone={role === "ADMIN" ? "indigo" : "neutral"} className="ml-auto">{role}</Badge>
        </div>
      </motion.div>
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Profile &amp; Settings — Account &amp; Preferences
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Manage personal details, notification channels, and privacy
            controls.
          </p>
        </div>
        <Badge tone={role === "ADMIN" ? "indigo" : "neutral"}>{role}</Badge>
      </div>

      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
      <Card>
        <CardHeader className="text-sm font-semibold">Account Details</CardHeader>
        <CardContent>
          <form onSubmit={handleSave} className="space-y-4">
            <Input
              label="Full name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Input label="Email address" disabled value={email} />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label="City"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Seattle, WA"
              />
              <Input
                label="Phone (kept private)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+1 (555) 000-0000"
              />
            </div>
            <div className="space-y-1.5">
              <label
                htmlFor="bio"
                className="block text-xs font-medium text-[var(--text-secondary)]"
              >
                Bio (optional)
              </label>
              <textarea
                id="bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-sm text-[var(--text-primary)]"
              />
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
              <p className="text-xs font-semibold text-[var(--text-secondary)]">
                Notification &amp; Privacy Preferences
              </p>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyInApp}
                  onChange={(e) => setNotifyInApp(e.target.checked)}
                />
                In-app match &amp; recovery notifications
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyEmail}
                  onChange={(e) => setNotifyEmail(e.target.checked)}
                />
                Email notifications (when email provider is configured)
              </label>
              <label className="flex items-center gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  checked={showApproximateLocation}
                  onChange={(e) =>
                    setShowApproximateLocation(e.target.checked)
                  }
                />
                Mask exact coordinates publicly (recommended)
              </label>
            </div>

            {savedMsg ? (
              <p role="status" className="text-xs text-emerald-400">
                {savedMsg}
              </p>
            ) : null}
            {actionError ? <ErrorNotice message={actionError} /> : null}

            <div className="flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
              <Button
                type="button"
                variant="danger"
                size="sm"
                onClick={handleDeleteAccount}
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete Account
              </Button>
              <Button
                type="submit"
                loading={saving}
                aria-label="Save Changes / Save Profile"
              >
                <Save className="h-4 w-4" />
                Save Profile
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      </motion.div>
    </div>
  );
}
