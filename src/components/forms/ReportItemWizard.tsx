"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
} from "lucide-react";
import { motion } from "motion/react";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { type LocationValue } from "@/components/forms/LocationPicker";
import {
  ReportItemStep1,
  ReportItemStep2,
  ReportItemStep3,
  type WizardCategory,
} from "@/components/forms/ReportItemSteps";

export function ReportItemWizard({ itemType }: { itemType: "LOST" | "FOUND" }) {
  const router = useRouter();
  const [step, setStep] = useState(1);
  const [categories, setCategories] = useState<WizardCategory[]>([]);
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
        return res.json() as Promise<{ categories?: WizardCategory[] }>;
      })
      .then((data: { categories?: WizardCategory[] }) => {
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
              <ReportItemStep1
                itemType={itemType}
                title={title}
                setTitle={setTitle}
                categoryId={categoryId}
                setCategoryId={setCategoryId}
                categories={categories}
                categoriesLoading={categoriesLoading}
                categoryLoadError={categoryLoadError}
                onRetryCategories={() => {
                  setCategoriesLoading(true);
                  setCategoryLoadError(null);
                  setCategoryLoadAttempt((attempt) => attempt + 1);
                }}
                description={description}
                setDescription={setDescription}
                brand={brand}
                setBrand={setBrand}
                model={model}
                setModel={setModel}
                color={color}
                setColor={setColor}
                distinguishingFeatures={distinguishingFeatures}
                setDistinguishingFeatures={setDistinguishingFeatures}
              />
            ) : null}

            {step === 2 ? (
              <ReportItemStep2
                itemType={itemType}
                eventAt={eventAt}
                setEventAt={setEventAt}
                location={location}
                setLocation={setLocation}
                rewardAmount={rewardAmount}
                setRewardAmount={setRewardAmount}
                storageInfo={storageInfo}
                setStorageInfo={setStorageInfo}
              />
            ) : null}

            {step === 3 ? (
              <ReportItemStep3
                itemType={itemType}
                privateDetails={privateDetails}
                setPrivateDetails={setPrivateDetails}
                files={files}
                setFiles={setFiles}
                contactPreference={contactPreference}
                setContactPreference={setContactPreference}
              />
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
