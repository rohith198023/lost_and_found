"use client";

import React, { useEffect, useRef } from "react";
import {
  loadGoogleMapsLibrary,
  subscribeToGoogleMapsAuthFailure,
} from "@/components/maps/google-maps-loader";
import type { MapMarkerItem } from "@/components/maps/LeafletMap";

const DEFAULT_CENTER: [number, number] = [47.6062, -122.3321];
const EMPTY_MARKERS: MapMarkerItem[] = [];

export function GoogleMapsMap({
  center = DEFAULT_CENTER,
  zoom = 12,
  selectedPin,
  onSelectPin,
  markers = EMPTY_MARKERS,
  heightClass = "h-72",
  onMarkerSelect,
  onLoadError,
}: {
  center?: [number, number];
  zoom?: number;
  selectedPin?: { lat: number; lng: number } | null;
  onSelectPin?: (lat: number, lng: number) => void;
  markers?: MapMarkerItem[];
  heightClass?: string;
  onMarkerSelect?: (item: MapMarkerItem) => void;
  onLoadError: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const markersRef = useRef<google.maps.Marker[]>([]);
  const infoWindowRef = useRef<google.maps.InfoWindow | null>(null);
  const [mapReady, setMapReady] = React.useState(false);
  const onSelectRef = useRef(onSelectPin);
  const onMarkerSelectRef = useRef(onMarkerSelect);
  const onLoadErrorRef = useRef(onLoadError);
  const initialViewRef = useRef({ center, zoom });

  useEffect(() => {
    onSelectRef.current = onSelectPin;
    onMarkerSelectRef.current = onMarkerSelect;
    onLoadErrorRef.current = onLoadError;
  }, [onSelectPin, onMarkerSelect, onLoadError]);

  useEffect(() => {
    let active = true;
    let clickListener: google.maps.MapsEventListener | null = null;
    const unsubscribeFromAuthFailure = subscribeToGoogleMapsAuthFailure(() => {
      if (active) onLoadErrorRef.current();
    });

    void loadGoogleMapsLibrary()
      .then(({ Map }) => {
        if (!active || !containerRef.current) return;

        const initialView = initialViewRef.current;
        const map = new Map(containerRef.current, {
          center: { lat: initialView.center[0], lng: initialView.center[1] },
          zoom: initialView.zoom,
          mapTypeControl: false,
          streetViewControl: false,
          keyboardShortcuts: true,
          gestureHandling: "cooperative",
        });
        mapRef.current = map;
        infoWindowRef.current = new google.maps.InfoWindow();
        clickListener = map.addListener(
          "click",
          (event: google.maps.MapMouseEvent) => {
          const point = event.latLng;
          if (point) {
            onSelectRef.current?.(
              Number(point.lat().toFixed(6)),
              Number(point.lng().toFixed(6))
            );
          }
          }
        );
        setMapReady(true);
      })
      .catch(() => {
        if (active) onLoadErrorRef.current();
      });

    return () => {
      active = false;
      unsubscribeFromAuthFailure();
      clickListener?.remove();
      for (const marker of markersRef.current) marker.setMap(null);
      markersRef.current = [];
      infoWindowRef.current?.close();
      infoWindowRef.current = null;
      mapRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    for (const marker of markersRef.current) marker.setMap(null);
    markersRef.current = [];

    const bounds = new google.maps.LatLngBounds();
    let markerCount = 0;

    if (selectedPin) {
      const position = { lat: selectedPin.lat, lng: selectedPin.lng };
      const marker = new google.maps.Marker({
        map,
        position,
        title: "Selected location",
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 9,
          fillColor: "#6366f1",
          fillOpacity: 0.9,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      markersRef.current.push(marker);
      bounds.extend(position);
      markerCount += 1;
    }

    for (const item of markers) {
      const position = { lat: item.latitude, lng: item.longitude };
      const isLost = item.itemType === "LOST";
      const marker = new google.maps.Marker({
        map,
        position,
        title: `${item.itemType}: ${item.title}`,
        icon: {
          path: google.maps.SymbolPath.CIRCLE,
          scale: 8,
          fillColor: isLost ? "#e11d48" : "#10b981",
          fillOpacity: 0.9,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => {
        const content = document.createElement("div");
        const title = document.createElement("strong");
        title.textContent = `${item.itemType}: ${item.title}`;
        const location = document.createElement("p");
        location.textContent = item.locationDescription;
        const link = document.createElement("a");
        link.href = `/items/${encodeURIComponent(item.id)}`;
        link.textContent = "View report";
        content.append(title, location, link);
        infoWindowRef.current?.setContent(content);
        infoWindowRef.current?.open({ map, anchor: marker });
        onMarkerSelectRef.current?.(item);
      });
      markersRef.current.push(marker);
      bounds.extend(position);
      markerCount += 1;
    }

    if (selectedPin) {
      map.setCenter({ lat: selectedPin.lat, lng: selectedPin.lng });
      map.setZoom(Math.max(map.getZoom() ?? 12, 13));
    } else if (markerCount > 0) {
      map.fitBounds(bounds, 30);
      if (markerCount === 1) map.setZoom(Math.max(map.getZoom() ?? 12, 13));
    }
  }, [mapReady, markers, selectedPin]);

  useEffect(() => {
    if (selectedPin) return;
    mapRef.current?.setCenter({ lat: center[0], lng: center[1] });
    mapRef.current?.setZoom(zoom);
  }, [center, selectedPin, zoom]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Interactive Google Map. Use arrow keys to navigate and click to select a location."
      className={`w-full rounded-xl border border-[var(--border-subtle)] overflow-hidden z-0 ${heightClass}`}
    />
  );
}
