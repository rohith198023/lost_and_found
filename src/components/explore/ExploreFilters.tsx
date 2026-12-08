"use client";

import React from "react";
import { Search } from "lucide-react";
import { Card, CardContent } from "@/components/ui/Card";

export interface ExploreCategory {
  id: string;
  name: string;
}

interface ExploreFiltersProps {
  q: string;
  setQ: (v: string) => void;
  itemType: "" | "LOST" | "FOUND";
  setItemType: (v: "" | "LOST" | "FOUND") => void;
  categoryId: string;
  setCategoryId: (v: string) => void;
  categories: ExploreCategory[];
  sort: "newest" | "oldest" | "eventAt";
  setSort: (v: "newest" | "oldest" | "eventAt") => void;
  color: string;
  setColor: (v: string) => void;
  dateFrom: string;
  setDateFrom: (v: string) => void;
  radiusKm: string;
  setRadiusKm: (v: string) => void;
  radiusCenter: { lat: number; lng: number } | null;
  setRadiusCenter: (v: { lat: number; lng: number } | null) => void;
  setPage: (p: number) => void;
}

export function ExploreFilters({
  q,
  setQ,
  itemType,
  setItemType,
  categoryId,
  setCategoryId,
  categories,
  sort,
  setSort,
  color,
  setColor,
  dateFrom,
  setDateFrom,
  radiusKm,
  setRadiusKm,
  radiusCenter,
  setRadiusCenter,
  setPage,
}: ExploreFiltersProps) {
  return (
    <Card>
      <CardContent className="p-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-2">
          <Search
            className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]"
            aria-hidden="true"
          />
          <input
            aria-label="Search items"
            value={q}
            onChange={(e) => {
              setPage(1);
              setQ(e.target.value);
            }}
            placeholder="Search title, brand, model, or location..."
            className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <select
          aria-label="Filter by report type"
          value={itemType}
          onChange={(e) => {
            setPage(1);
            setItemType(e.target.value as "" | "LOST" | "FOUND");
          }}
          className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
        >
          <option value="">All Types (Lost &amp; Found)</option>
          <option value="LOST">Lost Items</option>
          <option value="FOUND">Found Items</option>
        </select>

        <select
          aria-label="Filter by category"
          value={categoryId}
          onChange={(e) => {
            setPage(1);
            setCategoryId(e.target.value);
          }}
          className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
        >
          <option value="">All Categories</option>
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Sort order"
          value={sort}
          onChange={(e) =>
            setSort(e.target.value as "newest" | "oldest" | "eventAt")
          }
          className="h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-sm text-[var(--text-primary)]"
        >
          <option value="newest">Newest Reported</option>
          <option value="eventAt">Most Recent Event</option>
          <option value="oldest">Oldest Reported</option>
        </select>

        <div className="lg:col-span-5 flex flex-wrap items-center gap-3 pt-1">
          <input
            aria-label="Filter by color"
            value={color}
            onChange={(e) => {
              setPage(1);
              setColor(e.target.value);
            }}
            placeholder="Filter by color (e.g., Black)"
            className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          />
          <input
            aria-label="Filter by date reported"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setPage(1);
              setDateFrom(e.target.value);
            }}
            className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          />
          <select
            aria-label="Filter by distance radius"
            value={radiusKm}
            onChange={(e) => {
              setPage(1);
              setRadiusKm(e.target.value);
              if (e.target.value && !radiusCenter) {
                navigator.geolocation?.getCurrentPosition((pos) => {
                  setRadiusCenter({
                    lat: Number(pos.coords.latitude.toFixed(6)),
                    lng: Number(pos.coords.longitude.toFixed(6)),
                  });
                });
              }
            }}
            className="h-8 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 text-xs text-[var(--text-primary)]"
          >
            <option value="">Any distance</option>
            <option value="5">Within 5 km</option>
            <option value="25">Within 25 km</option>
            <option value="100">Within 100 km</option>
          </select>
          {(q || itemType || categoryId || color || dateFrom || radiusKm) && (
            <button
              type="button"
              onClick={() => {
                setQ("");
                setItemType("");
                setCategoryId("");
                setColor("");
                setDateFrom("");
                setRadiusKm("");
                setRadiusCenter(null);
                setPage(1);
              }}
              className="text-xs font-medium text-indigo-400 hover:text-indigo-300 cursor-pointer"
            >
              Clear filters
            </button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
