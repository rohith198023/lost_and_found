"use client";

import React, { useState } from "react";
import dynamic from "next/dynamic";
import type { MapMarkerItem } from "@/components/maps/LeafletMap";

const LeafletMap = dynamic(
  () => import("@/components/maps/LeafletMap").then((module) => module.LeafletMap),
  { ssr: false }
);
const GoogleMapsMap = dynamic(
  () =>
    import("@/components/maps/GoogleMapsMap").then(
      (module) => module.GoogleMapsMap
    ),
  { ssr: false }
);

type LocationMapProps = {
  center?: [number, number];
  zoom?: number;
  selectedPin?: { lat: number; lng: number } | null;
  onSelectPin?: (lat: number, lng: number) => void;
  markers?: MapMarkerItem[];
  heightClass?: string;
  onMarkerSelect?: (item: MapMarkerItem) => void;
};

const hasGoogleMapsKey = Boolean(
  process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim()
);

export function LocationMap(props: LocationMapProps) {
  const [googleMapsFailed, setGoogleMapsFailed] = useState(false);

  if (!hasGoogleMapsKey || googleMapsFailed) {
    return (
      <div className="space-y-2">
        {googleMapsFailed ? (
          <p role="status" className="text-xs text-amber-300">
            Google Maps could not load; OpenStreetMap is available as a fallback.
          </p>
        ) : null}
        <LeafletMap {...props} />
      </div>
    );
  }

  return (
    <GoogleMapsMap
      {...props}
      onLoadError={() => setGoogleMapsFailed(true)}
    />
  );
}
