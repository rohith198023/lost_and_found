"use client";

import React from "react";
import { CheckCircle2, ImagePlus, Lock } from "lucide-react";
import { motion } from "motion/react";
import { Input } from "@/components/ui/Input";
import {
  LocationPicker,
  type LocationValue,
} from "@/components/forms/LocationPicker";

export interface WizardCategory {
  id: string;
  name: string;
  slug: string;
}

interface Step1Props {
  itemType: "LOST" | "FOUND";
  title: string;
  setTitle: (v: string) => void;
  categoryId: string;
  setCategoryId: (v: string) => void;
  categories: WizardCategory[];
  categoriesLoading: boolean;
  categoryLoadError: string | null;
  onRetryCategories: () => void;
  description: string;
  setDescription: (v: string) => void;
  brand: string;
  setBrand: (v: string) => void;
  model: string;
  setModel: (v: string) => void;
  color: string;
  setColor: (v: string) => void;
  distinguishingFeatures: string;
  setDistinguishingFeatures: (v: string) => void;
}

export function ReportItemStep1({
  itemType,
  title,
  setTitle,
  categoryId,
  setCategoryId,
  categories,
  categoriesLoading,
  categoryLoadError,
  onRetryCategories,
  description,
  setDescription,
  brand,
  setBrand,
  model,
  setModel,
  color,
  setColor,
  distinguishingFeatures,
  setDistinguishingFeatures,
}: Step1Props) {
  return (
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
              {categoriesLoading ? "Loading categories..." : "Select a category"}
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
              onClick={onRetryCategories}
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
  );
}

interface Step2Props {
  itemType: "LOST" | "FOUND";
  eventAt: string;
  setEventAt: (v: string) => void;
  location: LocationValue;
  setLocation: (v: LocationValue) => void;
  rewardAmount: string;
  setRewardAmount: (v: string) => void;
  storageInfo: string;
  setStorageInfo: (v: string) => void;
}

export function ReportItemStep2({
  itemType,
  eventAt,
  setEventAt,
  location,
  setLocation,
  rewardAmount,
  setRewardAmount,
  storageInfo,
  setStorageInfo,
}: Step2Props) {
  return (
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
  );
}

interface Step3Props {
  itemType: "LOST" | "FOUND";
  privateDetails: string;
  setPrivateDetails: (v: string) => void;
  files: File[];
  setFiles: (files: File[]) => void;
  contactPreference: "IN_APP" | "EMAIL" | "PHONE";
  setContactPreference: (v: "IN_APP" | "EMAIL" | "PHONE") => void;
}

export function ReportItemStep3({
  itemType,
  privateDetails,
  setPrivateDetails,
  files,
  setFiles,
  contactPreference,
  setContactPreference,
}: Step3Props) {
  return (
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
  );
}
