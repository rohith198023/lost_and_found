"use client";

import React, { useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import { Input } from "@/components/ui/Input";
import { LocationMap } from "@/components/maps/LocationMap";

export interface LocationValue {
  locationDescription: string;
  latitude: number | null;
  longitude: number | null;
  formattedAddress?: string;
  placeId?: string;
}

interface SearchSuggestion {
  formattedAddress: string;
  placeId: string | null;
  latitude: number;
  longitude: number;
}

export function LocationPicker({
  value,
  onChange,
  label = "Location",
  placeholder = "Type an address or landmark to search...",
}: {
  value: LocationValue;
  onChange: (next: LocationValue) => void;
  label?: string;
  placeholder?: string;
}) {
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const suppressNextAutoRef = useRef(false);

  // Debounced live autocomplete via free Photon + Nominatim API
  useEffect(() => {
    if (suppressNextAutoRef.current) {
      suppressNextAutoRef.current = false;
      return;
    }
    const q = value.locationDescription.trim();
    if (q.length < 3) {
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/v1/location/search?q=${encodeURIComponent(q)}`
        );
        if (res.ok) {
          const data = (await res.json()) as { results?: SearchSuggestion[] };
          setSuggestions(data.results ?? []);
        }
      } catch {
        // Ignore transient network errors
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [value.locationDescription]);

  async function handleAddressSearch() {
    if (value.locationDescription.trim().length < 2) return;
    setSearching(true);
    try {
      const res = await fetch(
        `/api/v1/location/search?q=${encodeURIComponent(value.locationDescription.trim())}`
      );
      if (res.ok) {
        const data = (await res.json()) as { results?: SearchSuggestion[] };
        setSuggestions(data.results ?? []);
      }
    } finally {
      setSearching(false);
    }
  }

  async function handleMapPinSelect(lat: number, lng: number) {
    onChange({ ...value, latitude: lat, longitude: lng });
    try {
      const res = await fetch(
        `/api/v1/location/reverse?lat=${lat}&lng=${lng}`
      );
      if (res.ok) {
        const data = (await res.json()) as { result?: SearchSuggestion | null };
        if (data.result?.formattedAddress) {
          suppressNextAutoRef.current = true;
          onChange({
            locationDescription: data.result.formattedAddress,
            formattedAddress: data.result.formattedAddress,
            placeId: data.result.placeId ?? undefined,
            latitude: lat,
            longitude: lng,
          });
        }
      }
    } catch {
      // Keep coordinates even if reverse lookup fails
    }
  }

  function useBrowserGeolocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      void handleMapPinSelect(
        Number(pos.coords.latitude.toFixed(6)),
        Number(pos.coords.longitude.toFixed(6))
      );
    });
  }

  return (
    <div className="space-y-3">
      <div className="space-y-1.5">
        <label
          htmlFor="location-autocomplete"
          className="block text-xs font-medium text-[var(--text-secondary)]"
        >
          {label} <span className="text-rose-400">*</span>
        </label>
        <div className="flex gap-2">
          <div className="relative flex-1">
            <MapPin
              className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <input
              id="location-autocomplete"
              required
              value={value.locationDescription}
              onChange={(e) =>
                onChange({ ...value, locationDescription: e.target.value })
              }
              placeholder={placeholder}
              className="w-full h-10 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] pl-9 pr-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <button
            type="button"
            onClick={handleAddressSearch}
            disabled={searching}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
          >
            <Search className="h-3.5 w-3.5" aria-hidden="true" />
            {searching ? "Finding..." : "Find"}
          </button>
        </div>

        {suggestions.length > 0 ? (
          <ul className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] divide-y divide-[var(--border-subtle)] text-xs">
            {suggestions.map((s, idx) => (
              <li key={`${s.placeId ?? idx}`}>
                <button
                  type="button"
                  onClick={() => {
                    suppressNextAutoRef.current = true;
                    onChange({
                      locationDescription: s.formattedAddress,
                      formattedAddress: s.formattedAddress,
                      placeId: s.placeId ?? undefined,
                      latitude: s.latitude,
                      longitude: s.longitude,
                    });
                    setSuggestions([]);
                  }}
                  className="w-full text-left px-3 py-2 hover:bg-[var(--bg-elevated)] text-[var(--text-primary)] cursor-pointer"
                >
                  {s.formattedAddress}
                </button>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
          <span>
            Google Maps when configured; OpenStreetMap fallback. Click the map to pin and fill the address.
          </span>
          <button
            type="button"
            onClick={useBrowserGeolocation}
            className="text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
          >
            Use my current GPS
          </button>
        </div>
      </div>

      <LocationMap
        heightClass="h-60"
        selectedPin={
          value.latitude !== null && value.longitude !== null
            ? { lat: value.latitude, lng: value.longitude }
            : null
        }
        onSelectPin={(lat, lng) => {
          void handleMapPinSelect(lat, lng);
        }}
      />

      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Latitude (optional)"
          type="number"
          step="any"
          value={value.latitude ?? ""}
          onChange={(e) =>
            onChange({
              ...value,
              latitude: e.target.value ? Number(e.target.value) : null,
            })
          }
          placeholder="47.6062"
        />
        <Input
          label="Longitude (optional)"
          type="number"
          step="any"
          value={value.longitude ?? ""}
          onChange={(e) =>
            onChange({
              ...value,
              longitude: e.target.value ? Number(e.target.value) : null,
            })
          }
          placeholder="-122.3321"
        />
      </div>
    </div>
  );
}
