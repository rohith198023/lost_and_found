"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export interface MapMarkerItem {
  id: string;
  title: string;
  itemType: "LOST" | "FOUND";
  latitude: number;
  longitude: number;
  locationDescription: string;
}

export function LeafletMap({
  center = [47.6062, -122.3321],
  zoom = 12,
  selectedPin,
  onSelectPin,
  markers = [],
  heightClass = "h-72",
  onMarkerSelect,
}: {
  center?: [number, number];
  zoom?: number;
  selectedPin?: { lat: number; lng: number } | null;
  onSelectPin?: (lat: number, lng: number) => void;
  markers?: MapMarkerItem[];
  heightClass?: string;
  onMarkerSelect?: (item: MapMarkerItem) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelectPin);
  const initialViewRef = useRef({ center, zoom });

  useEffect(() => {
    onSelectRef.current = onSelectPin;
  }, [onSelectPin]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialView = initialViewRef.current;
    const map = L.map(containerRef.current, {
      center: initialView.center,
      zoom: initialView.zoom,
      zoomControl: true,
    });

    const geoapifyKey = process.env.NEXT_PUBLIC_GEOAPIFY_API_KEY?.trim() ?? "";
    const tileUrl = geoapifyKey
      ? `https://maps.geoapify.com/v1/tile/dark-matter-purple-roads/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(geoapifyKey)}`
      : "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    const attribution = geoapifyKey
      ? 'Powered by <a href="https://www.geoapify.com/">Geoapify</a> | &copy; OpenStreetMap contributors'
      : "&copy; OpenStreetMap contributors";

    L.tileLayer(tileUrl, {
      attribution,
      maxZoom: 19,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on("click", (e: L.LeafletMouseEvent) => {
      if (onSelectRef.current) {
        onSelectRef.current(
          Number(e.latlng.lat.toFixed(6)),
          Number(e.latlng.lng.toFixed(6))
        );
      }
    });

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    mapRef.current?.setView(center, zoom);
  }, [center, zoom]);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();

    if (selectedPin) {
      L.circleMarker([selectedPin.lat, selectedPin.lng], {
        radius: 9,
        color: "#6366f1",
        fillColor: "#818cf8",
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(
          `Pinned: ${selectedPin.lat.toFixed(4)}, ${selectedPin.lng.toFixed(4)}`
        )
        .addTo(group);
      map.setView([selectedPin.lat, selectedPin.lng], Math.max(map.getZoom(), 13));
    }

    if (markers.length > 0) {
      const bounds: Array<[number, number]> = [];
      for (const item of markers) {
        const isLost = item.itemType === "LOST";
        const marker = L.circleMarker([item.latitude, item.longitude], {
          radius: 8,
          color: isLost ? "#fb7185" : "#34d399",
          fillColor: isLost ? "#e11d48" : "#10b981",
          fillOpacity: 0.85,
          weight: 2,
        });
        marker.bindPopup(
          `<div style="font-family:sans-serif;font-size:12px;line-height:1.4">
            <strong>${item.itemType}:</strong> ${item.title.replace(/</g, "&lt;")}<br/>
            <span style="color:#52525b">${item.locationDescription.replace(/</g, "&lt;")}</span><br/>
            <a href="/items/${item.id}" style="color:#4f46e5;font-weight:600">View Report →</a>
          </div>`
        );
        marker.on("click", () => onMarkerSelect?.(item));
        marker.addTo(group);
        bounds.push([item.latitude, item.longitude]);
      }
      if (bounds.length > 0 && !selectedPin) {
        map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
      }
    }
  }, [selectedPin, markers, onMarkerSelect]);

  return (
    <div
      ref={containerRef}
      aria-label="Interactive OpenStreetMap"
      className={`w-full rounded-xl border border-[var(--border-subtle)] overflow-hidden z-0 ${heightClass}`}
    />
  );
}
