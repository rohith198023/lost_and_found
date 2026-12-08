"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ImagePlus,
  Lock,
} from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  LocationPicker,
  type LocationValue,
} from "@/components/forms/LocationPicker";

interface Category {
  id: string;
  name: string;
  slug: string;
}

export function ReportItemWizard({ itemType }: { itemType: "LOST" | "FOUND" }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState<Category[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoryLoadError, setCategoryLoadError] = useState<string | null>(
    null
  );
  const [categoryLoadAttempt, setCategoryLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);
  const submittedPayloadRef = useRef<object | null>(null);
  const uploadedFilesRef = useRef(new Set<File>());

  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [color, setColor] = useState("");
  const [distinguishingFeatures, setDistinguishingFeatures] = useState("");

  const [eventAt, setEventAt] = useState(() => {
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    return now.toISOString().slice(0, 16);
  });
  const [location, setLocation] = useState<LocationValue>({
    locationDescription: "",
    latitude: null,
    longitude: null,
  });
  const [rewardAmount, setRewardAmount] = useState("");
  const [storageInfo, setStorageInfo] = useState("");

  const [privateDetails, setPrivateDetails] = useState("");
  const [contactPreference, setContactPreference] = useState<
    "IN_APP" | "EMAIL" | "PHONE"
  >("IN_APP");
  const [files, setFiles] = useState<File[]>([]);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/items/categories")
      .then((res) => {
        if (!res.ok) throw new Error("Category request failed.");
        return res.json() as Promise<{ categories?: Category[] }>;
      })
      .then((data: { categories?: Category[] }) => {
        const loadedCategories = data.categories;
        const firstCategory = loadedCategories?.[0];
        if (!loadedCategories?.length || !firstCategory) {
          throw new Error("No item categories are available.");
        }
        if (!active) return;
        setCategories(loadedCategories);
        setCategoryId((current) => current || firstCategory.id);
      })
      .catch(() => {
        if (active) {
          setCategoryLoadError(
            "Categories could not be loaded. Check your connection and try again."
          );
        }
      })
      .finally(() => {
        if (active) setCategoriesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [categoryLoadAttempt]);

  function validateStep(currentStep: number): string | null {
    if (currentStep === 1) {
      if (title.trim().length < 3) return "Title must be at least 3 characters.";
      if (!categoryId) return "Please select a category.";
      if (description.trim().length < 10)
        return "Description must be at least 10 characters.";
    }
    if (currentStep === 2) {
      if (!eventAt) return "Please enter the date and approximate time.";
      if (location.locationDescription.trim().length < 3)
        return "Please enter a location description.";
    }
    return null;
  }

  function handleNext() {
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }
    setError(null);
    setStep((s) => Math.min(3, s + 1));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const msg = validateStep(step);
    if (msg) {
      setError(msg);
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const endpoint =
        itemType === "LOST" ? "/api/v1/items/lost" : "/api/v1/items/found";

      const payload = {
        title: title.trim(),
        categoryId,
        description: description.trim(),
        privateDetails: privateDetails.trim() || undefined,
        brand: brand.trim() || undefined,
        model: model.trim() || undefined,
        color: color.trim() || undefined,
        distinguishingFeatures: distinguishingFeatures.trim() || undefined,
        eventAt: new Date(eventAt).toISOString(),
        locationDescription: location.locationDescription.trim(),
        latitude: location.latitude,
        longitude: location.longitude,
        formattedAddress: location.formattedAddress,
        placeId: location.placeId,
        contactPreference,
        ...(itemType === "LOST" && rewardAmount
          ? { rewardAmount: Number(rewardAmount), rewardCurrency: "USD" }
          : {}),
        ...(itemType === "FOUND" && storageInfo.trim()
          ? { storageInfo: storageInfo.trim() }
          : {}),
      };
      const submissionPayload = submittedPayloadRef.current ?? payload;
      submittedPayloadRef.current = submissionPayload;
      const idempotencyKey =
        idempotencyKeyRef.current ?? crypto.randomUUID();
      idempotencyKeyRef.current = idempotencyKey;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(submissionPayload),
      });

      const data = (await res.json()) as {
        item?: { id: string };
        error?: { message: string; code?: string };
      };

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      if (!res.ok || !data.item) {
        setError(data.error?.message ?? "Failed to submit item report.");
        return;
      }

      let failedUploads = 0;
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (uploadedFilesRef.current.has(file)) continue;

        const formData = new FormData();
        formData.append("file", file);
        formData.append("itemId", data.item.id);
        formData.append("isPrimary", i === 0 ? "true" : "false");
        try {
          const uploadRes = await fetch("/api/v1/images", {
            method: "POST",
            body: formData,
          });
          if (!uploadRes.ok) {
            failedUploads += 1;
            continue;
          }
          uploadedFilesRef.current.add(file);
        } catch {
          failedUploads += 1;
        }
      }

      if (failedUploads > 0) {
        setError(
          "Your report was saved, but some photos could not be uploaded. Submit again to retry the photos without creating a duplicate report."
        );
        return;
      }

      router.push(`/items/${data.item.id}`);
      router.refresh();
    } catch {
      setError("Network error while submitting report.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="mb-6 space-y-2">
        <span className="font-mono text-xs uppercase tracking-wider text-indigo-400">
          {itemType === "LOST" ? "Lost Item Report" : "Found Item Report"}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
          {itemType === "LOST"
            ? "Report a Lost Belonging"
            : "Report a Found Item"}
        </h1>
        <p className="text-sm text-[var(--text-secondary)]">
          {itemType === "LOST"
            ? "Provide clear details so our Gemini AI engine can scan active found reports."
            : "Keep unique identifying details private so our AI agent can verify the true owner."}
        </p>
      </div>

      {/* Step Indicator */}
      <div className="mb-6 grid grid-cols-3 gap-2" aria-label="Form progress">
        {[
          { num: 1, label: "Item Details" },
          { num: 2, label: "Location & Time" },
          { num: 3, label: "Photos & Privacy" },
        ].map((s) => (
          <div
            key={s.num}
            className={`relative overflow-hidden rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
              step === s.num
                ? "border-indigo-500/60 bg-indigo-500/15 text-indigo-300"
                : step > s.num
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)]"
            }`}
          >
            {step === s.num ? (
              <motion.span
                layoutId="report-step-indicator"
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-0.5 bg-gradient-to-r from-[#7167f0] to-[#25b8aa]"
                transition={{ type: "spring", stiffness: 380, damping: 32 }}
              />
            ) : null}
            {step > s.num ? (
              <CheckCircle2 className="mr-1 inline h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <span className="mr-1.5 font-mono">0{s.num}</span>
            )}
            {s.label}
          </div>
        ))}
      </div>

      <motion.div
        key={step}
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.32 }}
      >
      <Card>
        <CardContent className="p-6">
          {error ? (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              role="alert"
              className="mb-5 flex items-start gap-2 rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-300"
            >
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </motion.div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-5">
            {step === 1 ? (
              <>
                <Input
                  label="Item title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    itemType === "LOST"
                      ? "e.g., Space Black MacBook Pro 14-inch"
                      : "e.g., Black Leather Bifold Wallet"
                  }
                />

                <div className="space-y-1.5">
                  <label
                    htmlFor="categoryId"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Category <span className="text-rose-400">*</span>
                  </label>
                  <select
                    id="categoryId"
                    required
                    value={categoryId}
                    disabled={categoriesLoading || Boolean(categoryLoadError)}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {categoriesLoading || categories.length === 0 ? (
                      <option value="">
                        {categoriesLoading
                          ? "Loading categories..."
                          : "Select a category"}
                      </option>
                    ) : null}
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                  {categoryLoadError ? (
                    <div
                      role="alert"
                      className="flex items-center justify-between gap-3 text-xs text-rose-300"
                    >
                      <span>{categoryLoadError}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setCategoriesLoading(true);
                          setCategoryLoadError(null);
                          setCategoryLoadAttempt((attempt) => attempt + 1);
                        }}
                        className="shrink-0 font-semibold underline underline-offset-2"
                      >
                        Retry
                      </button>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="description"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Public description <span className="text-rose-400">*</span>
                  </label>
                  <textarea
                    id="description"
                    required
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Describe appearance, size, material, and general condition without revealing secret ownership details..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                  <Input
                    label="Brand"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    placeholder="Apple, Sony, Bellroy..."
                  />
                  <Input
                    label="Model"
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    placeholder="A2918, WH-1000XM5..."
                  />
                  <Input
                    label="Primary Color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    placeholder="Black, Silver, Navy..."
                  />
                </div>

                <Input
                  label="Publicly visible distinguishing features (optional)"
                  value={distinguishingFeatures}
                  onChange={(e) => setDistinguishingFeatures(e.target.value)}
                  placeholder="e.g., Small dent on top-right corner"
                />
              </>
            ) : null}

            {step === 2 ? (
              <>
                <Input
                  label={
                    itemType === "LOST"
                      ? "Date & approximate time lost"
                      : "Date & time found"
                  }
                  type="datetime-local"
                  required
                  value={eventAt}
                  onChange={(e) => setEventAt(e.target.value)}
                />

                <LocationPicker
                  value={location}
                  onChange={setLocation}
                  label={
                    itemType === "LOST"
                      ? "Last known location"
                      : "Location where item was found"
                  }
                />

                {itemType === "LOST" ? (
                  <Input
                    label="Optional reward amount (USD)"
                    type="number"
                    min="0"
                    value={rewardAmount}
                    onChange={(e) => setRewardAmount(e.target.value)}
                    placeholder="e.g., 50"
                  />
                ) : (
                  <Input
                    label="Storage / collection information (optional)"
                    value={storageInfo}
                    onChange={(e) => setStorageInfo(e.target.value)}
                    placeholder="e.g., Turned in to Central Library Security Desk"
                  />
                )}
              </>
            ) : null}

            {step === 3 ? (
              <>
                <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-4 space-y-2">
                  <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Private Verification Details (Never Shown Publicly)
                  </div>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {itemType === "FOUND"
                      ? "Record specific hidden details (contents, engraving, wallpaper, serial suffix). Our AI verification agent uses this to test claimants."
                      : "Record private proof details you can cite to prove ownership (serial number, lock screen, hidden inscription)."}
                  </p>
                  <textarea
                    aria-label="Private verification details"
                    rows={3}
                    value={privateDetails}
                    onChange={(e) => setPrivateDetails(e.target.value)}
                    placeholder="e.g., Engraving inside lid reads 'J.M. 2024', contains green transit card..."
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)] p-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div className="space-y-2">
                  <label
                    htmlFor="item-images"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Upload photos (JPEG, PNG, WebP — max 5 MB each, up to 6)
                  </label>
                  <label
                    htmlFor="item-images"
                    className="group flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-elevated)] p-6 text-center transition hover:border-indigo-500/60 hover:bg-indigo-500/[0.04]"
                  >
                    <ImagePlus
                      className="mb-2 h-6 w-6 text-[var(--text-secondary)] transition-transform duration-300 group-hover:-translate-y-1 group-hover:scale-110 group-hover:text-indigo-300"
                      aria-hidden="true"
                    />
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      Click to select images
                    </span>
                    <span className="text-xs text-[var(--text-muted)] mt-1">
                      EXIF &amp; GPS metadata is automatically stripped on upload.
                    </span>
                    <input
                      id="item-images"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      multiple
                      className="sr-only"
                      onChange={(e) => {
                        const selected = Array.from(e.target.files ?? []).slice(0, 6);
                        setFiles(selected);
                      }}
                    />
                  </label>
                  {files.length > 0 ? (
                    <ul className="space-y-1 text-xs text-[var(--text-secondary)]">
                      {files.map((f, index) => (
                        <motion.li
                          key={`${f.name}-${f.lastModified}`}
                          initial={{ opacity: 0, x: -6 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: index * 0.04 }}
                          className="flex items-center gap-2"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                          {f.name} ({Math.round(f.size / 1024)} KB)
                        </motion.li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="contactPreference"
                    className="block text-xs font-medium text-[var(--text-secondary)]"
                  >
                    Preferred coordination channel
                  </label>
                  <select
                    id="contactPreference"
                    value={contactPreference}
                    onChange={(e) =>
                      setContactPreference(
                        e.target.value as "IN_APP" | "EMAIL" | "PHONE"
                      )
                    }
                    className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    <option value="IN_APP">Secure In-App Chat (Recommended)</option>
                    <option value="EMAIL">Email Notification</option>
                    <option value="PHONE">Phone (Shared only after approval)</option>
                  </select>
                </div>
              </>
            ) : null}

            <div className="flex items-center justify-between pt-4 border-t border-[var(--border-subtle)]">
              {step > 1 ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep((s) => s - 1)}
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back
                </Button>
              ) : (
                <div />
              )}

              {step < 3 ? (
                <Button type="button" onClick={handleNext}>
                  Next step
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              ) : (
                <Button type="submit" loading={loading}>
                  Submit {itemType === "LOST" ? "Lost" : "Found"} Report
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>
      </motion.div>
    </div>
  );
}
