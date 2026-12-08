"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Calendar,
  List,
  Map as MapIcon,
  MapPin,
  Search,
} from "lucide-react";
import { motion } from "motion/react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorNotice } from "@/components/ui/ErrorNotice";
import { LocationMap } from "@/components/maps/LocationMap";
import {
  ExploreFilters,
  type ExploreCategory,
} from "@/components/explore/ExploreFilters";

interface ItemRow {
  id: string;
  title: string;
  description: string;
  itemType: "LOST" | "FOUND";
  categoryName: string;
  brand: string | null;
  color: string | null;
  status: string;
  eventAt: string;
  latitude: number | null;
  longitude: number | null;
  locationDescription: string;
  images: Array<{ id: string; url: string }>;
}

export default function ExplorePage() {
  const [items, setItems] = useState<ItemRow[]>([]);
  const [categories, setCategories] = useState<ExploreCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"list" | "map">("list");

  const [q, setQ] = useState("");
  const [itemType, setItemType] = useState<"" | "LOST" | "FOUND">("");
  const [categoryId, setCategoryId] = useState("");
  const [color, setColor] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest" | "eventAt">("newest");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [dateFrom, setDateFrom] = useState("");
  const [radiusKm, setRadiusKm] = useState("");
  const [radiusCenter, setRadiusCenter] = useState<{ lat: number; lng: number } | null>(null);
  const [selectedItem, setSelectedItem] = useState<ItemRow | null>(null);

  const loadCategories = useCallback(async () => {
    try {
      const res = await fetch("/api/v1/items/categories");
      if (!res.ok) throw new Error("Category request failed");
      const data = (await res.json()) as { categories?: ExploreCategory[] };
      setCategoryError(null);
      setCategories(data.categories ?? []);
    } catch {
      setCategoryError("Unable to load categories.");
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(loadCategories);
  }, [loadCategories]);

  const fetchItems = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (itemType) params.set("itemType", itemType);
      if (categoryId) params.set("categoryId", categoryId);
      if (color.trim()) params.set("color", color.trim());
      if (dateFrom) params.set("dateFrom", new Date(`${dateFrom}T00:00:00`).toISOString());
      if (radiusKm && radiusCenter) {
        params.set("lat", String(radiusCenter.lat));
        params.set("lng", String(radiusCenter.lng));
        params.set("radiusKm", radiusKm);
      }
      params.set("sort", sort);
      params.set("page", String(page));
      params.set("limit", "12");

      const res = await fetch(`/api/v1/items?${params.toString()}`);
      if (!res.ok) throw new Error("Item search request failed");
      const data = (await res.json()) as {
        data: ItemRow[];
        pagination: { totalPages: number; total: number };
      };
      setItems(data.data);
      setTotalPages(data.pagination.totalPages);
      setTotal(data.pagination.total);
    } catch {
      setLoadError("Unable to load reports. Check your connection and retry.");
    } finally {
      setLoading(false);
    }
  }, [q, itemType, categoryId, color, sort, page, dateFrom, radiusKm, radiusCenter]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void Promise.resolve().then(fetchItems);
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchItems]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--text-muted)]">
            Public intelligence index
          </p>
          <h1 className="text-3xl font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            Explore Lost &amp; Found Reports
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {total.toLocaleString()} active public reports indexed with AI
            attributes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant={viewMode === "list" ? "primary" : "outline"}
            size="sm"
            onClick={() => setViewMode("list")}
          >
            <List className="h-3.5 w-3.5" aria-hidden="true" />
            Grid View
          </Button>
          <Button
            variant={viewMode === "map" ? "primary" : "outline"}
            size="sm"
            onClick={() => setViewMode("map")}
          >
            <MapIcon className="h-3.5 w-3.5" aria-hidden="true" />
            Map &amp; Coordinates
          </Button>
        </div>
      </div>

      {/* Filters */}
      <ExploreFilters
        q={q}
        setQ={setQ}
        itemType={itemType}
        setItemType={setItemType}
        categoryId={categoryId}
        setCategoryId={setCategoryId}
        categories={categories}
        sort={sort}
        setSort={setSort}
        color={color}
        setColor={setColor}
        dateFrom={dateFrom}
        setDateFrom={setDateFrom}
        radiusKm={radiusKm}
        setRadiusKm={setRadiusKm}
        radiusCenter={radiusCenter}
        setRadiusCenter={setRadiusCenter}
        setPage={setPage}
      />

      {categoryError ? (
        <ErrorNotice
          message={categoryError}
          onRetry={() => void loadCategories()}
        />
      ) : null}

      {loading ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div
              key={n}
              className="h-56 animate-pulse rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            />
          ))}
        </div>
      ) : loadError ? (
        <ErrorNotice
          message={loadError}
          onRetry={() => {
            setLoading(true);
            void fetchItems();
          }}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching reports found"
          description="Try broadening your search filters, or submit a new Lost or Found report so our AI can watch for future matches."
          action={
            <div className="flex gap-2">
              <Link
                href="/report/lost"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-medium text-white"
              >
                Report Lost Item
              </Link>
              <Link
                href="/report/found"
                className="rounded-lg border border-[var(--border-strong)] px-4 py-2 text-xs font-medium"
              >
                Report Found Item
              </Link>
            </div>
          }
        />
      ) : viewMode === "map" ? (
        <Card>
          <CardContent className="p-2 sm:p-3">
            <div className="relative grid h-[620px] grid-cols-1 overflow-hidden rounded-xl border border-[var(--border-subtle)] lg:grid-cols-[minmax(0,1fr)_340px]">
              <div className="relative min-h-[420px]">
                <LocationMap
                  heightClass="h-full"
                  onMarkerSelect={(marker) => {
                    const item = items.find((candidate) => candidate.id === marker.id);
                    if (item) setSelectedItem(item);
                  }}
                  markers={items
                    .filter(
                      (i): i is ItemRow & { latitude: number; longitude: number } =>
                        i.latitude !== null && i.longitude !== null
                    )
                    .map((i) => ({
                      id: i.id,
                      title: i.title,
                      itemType: i.itemType,
                      latitude: i.latitude,
                      longitude: i.longitude,
                      locationDescription: i.locationDescription,
                    }))}
                />
                <div className="absolute left-3 top-3 z-[500] flex gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-primary)]/95 p-2 text-[10px] shadow-lg backdrop-blur">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-full bg-rose-500" /> Lost
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[var(--text-secondary)]">
                    <span className="h-2 w-2 rounded-full bg-emerald-500" /> Found
                  </span>
                </div>
              </div>

              <aside className="absolute inset-x-3 bottom-3 z-[500] max-h-[46%] overflow-y-auto rounded-xl border border-[var(--border-strong)] bg-[var(--bg-surface)] p-3 shadow-2xl lg:static lg:max-h-none lg:rounded-none lg:border-y-0 lg:border-r-0 lg:border-l lg:border-t-0 lg:p-4">
                {selectedItem ? (
                  <motion.div initial={{ opacity: 0, x: 8 }} animate={{ opacity: 1, x: 0 }}>
                    {selectedItem.images[0] ? (
                      <Image
                        src={selectedItem.images[0].url}
                        alt={selectedItem.title}
                        width={600}
                        height={360}
                        unoptimized
                        className="mb-3 h-36 w-full rounded-lg object-cover"
                      />
                    ) : null}
                    <Badge tone={selectedItem.itemType === "LOST" ? "rose" : "emerald"}>
                      {selectedItem.itemType}
                    </Badge>
                    <h2 className="mt-3 text-base font-semibold">{selectedItem.title}</h2>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {selectedItem.description}
                    </p>
                    <p className="mt-3 flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
                      <MapPin className="h-3.5 w-3.5" /> {selectedItem.locationDescription}
                    </p>
                    <Link
                      href={`/items/${selectedItem.id}`}
                      className="mt-4 inline-flex h-9 w-full items-center justify-center rounded-lg bg-[#5b4ee6] text-xs font-semibold text-white hover:bg-[#4e41d8]"
                    >
                      View full details
                    </Link>
                  </motion.div>
                ) : (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold">Reports near this area</p>
                    {items.slice(0, 8).map((item) => (
                      <button
                        type="button"
                        key={item.id}
                        onClick={() => setSelectedItem(item)}
                        className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 text-left hover:border-[#7167f0]/50"
                      >
                        <span className="block truncate text-xs font-semibold">{item.title}</span>
                        <span className="mt-1 block truncate text-[11px] text-[var(--text-muted)]">
                          {item.locationDescription}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item, index) => (
              <motion.div
                key={item.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.38, delay: Math.min(index * 0.05, 0.25) }}
              >
              <Link href={`/items/${item.id}`} className="group block h-full">
                <Card className="h-full overflow-hidden transition duration-300 group-hover:-translate-y-1 group-hover:border-[#7167f0]/50 group-hover:shadow-[0_18px_44px_rgba(0,0,0,.2)]">
                  {item.images[0] ? (
                    <div className="relative h-40 w-full overflow-hidden bg-[var(--bg-elevated)] border-b border-[var(--border-subtle)]">
                      <Image
                        src={item.images[0].url}
                        alt={item.title}
                        fill
                        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        unoptimized
                        className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                      />
                    </div>
                  ) : null}
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={item.itemType === "LOST" ? "rose" : "emerald"}>
                        {item.itemType}
                      </Badge>
                      <span className="text-xs text-[var(--text-muted)]">
                        {item.categoryName}
                      </span>
                    </div>
                    <h2 className="text-base font-semibold text-[var(--text-primary)] group-hover:text-indigo-400 transition-colors line-clamp-1">
                      {item.title}
                    </h2>
                    <p className="text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-2">
                      {item.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
                      <span className="inline-flex items-center gap-1 truncate max-w-[180px]">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {item.locationDescription}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {new Date(item.eventAt).toLocaleDateString()}
                      </span>
                    </div>
                  </CardContent>
                </Card>
              </Link>
              </motion.div>
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between pt-4">
              <Button
                variant="outline"
                size="sm"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
