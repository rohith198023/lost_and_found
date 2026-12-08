import { logger } from "@/lib/logging/logger";
import { isValidCoordinates } from "@/lib/utilities/geo";
import { z } from "zod";

export interface GeocodingResult {
  formattedAddress: string;
  placeId: string | null;
  latitude: number;
  longitude: number;
  city: string | null;
  state: string | null;
  country: string | null;
  postalCode: string | null;
}

export interface ILocationProvider {
  isConfigured(): boolean;
  getProviderName(): string;
  geocodeAddress(address: string): Promise<GeocodingResult | null>;
  reverseGeocode(lat: number, lng: number): Promise<GeocodingResult | null>;
  searchAddresses(query: string): Promise<GeocodingResult[]>;
}

interface PhotonFeature {
  geometry: { coordinates: [number, number] }; // [lng, lat]
  properties: {
    osm_id?: number;
    name?: string;
    street?: string;
    housenumber?: string;
    city?: string;
    state?: string;
    country?: string;
    postcode?: string;
  };
}

interface NominatimItem {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
  address?: {
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
    postcode?: string;
  };
}

interface GeoapifyResult {
  place_id?: string;
  formatted?: string;
  lat: number;
  lon: number;
  city?: string;
  state?: string;
  country?: string;
  postcode?: string;
}

const OSM_HEADERS = {
  "User-Agent": "LostAndFoundDetective/1.0 (OpenSourceRecoveryApp)",
  Accept: "application/json",
};

/**
 * 100% Free, Open-Source-Powered Location Intelligence:
 * - Primary (when GEOAPIFY_API_KEY is set): Geoapify (OSM + Photon-style autocomplete & geocoding, 3,000 free req/day)
 * - Automatic Free Fallback: Photon (Komoot) + OpenStreetMap Nominatim
 */
export class OpenStreetMapLocationProvider implements ILocationProvider {
  private readonly geoapifyKey: string;

  constructor() {
    this.geoapifyKey = process.env.GEOAPIFY_API_KEY?.trim() ?? "";
  }

  public isConfigured(): boolean {
    return true;
  }

  public getProviderName(): string {
    return this.geoapifyKey
      ? "Geoapify (OpenStreetMap Free Tier)"
      : "OpenStreetMap (Photon + Nominatim + Leaflet)";
  }

  public async searchAddresses(query: string): Promise<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    // 1. Primary: Geoapify Autocomplete (when GEOAPIFY_API_KEY is configured)
    if (this.geoapifyKey) {
      try {
        const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
        url.searchParams.set("text", trimmed);
        url.searchParams.set("limit", "5");
        url.searchParams.set("format", "json");
        url.searchParams.set("apiKey", this.geoapifyKey);

        const res = await fetch(url.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(4000),
        });

        if (res.ok) {
          const data = (await res.json()) as { results?: GeoapifyResult[] };
          const results = data.results ?? [];
          if (results.length > 0) {
            return results.map((r) => ({
              formattedAddress: r.formatted ?? trimmed,
              placeId: r.place_id ? `geoapify:${r.place_id}` : null,
              latitude: r.lat,
              longitude: r.lon,
              city: r.city ?? null,
              state: r.state ?? null,
              country: r.country ?? null,
              postalCode: r.postcode ?? null,
            }));
          }
        }
      } catch (error) {
        logger.warn("Geoapify autocomplete failed, falling back to Photon/OSM", {
          module: "LocationProvider",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // 2. Fallback: Photon by Komoot (fast open-source autocomplete)
    try {
      const url = new URL("https://photon.komoot.io/api/");
      url.searchParams.set("q", trimmed);
      url.searchParams.set("limit", "5");

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const data = (await res.json()) as { features?: PhotonFeature[] };
        const features = data.features ?? [];
        if (features.length > 0) {
          return features.map((f) => {
            const p = f.properties;
            const parts = [
              p.name,
              p.housenumber && p.street
                ? `${p.housenumber} ${p.street}`
                : p.street,
              p.city,
              p.state,
              p.country,
            ].filter(Boolean);
            return {
              formattedAddress: parts.join(", ") || trimmed,
              placeId: p.osm_id ? `osm:${p.osm_id}` : null,
              latitude: f.geometry.coordinates[1],
              longitude: f.geometry.coordinates[0],
              city: p.city ?? null,
              state: p.state ?? null,
              country: p.country ?? null,
              postalCode: p.postcode ?? null,
            };
          });
        }
      }
    } catch (error) {
      logger.warn("Photon autocomplete failed, falling back to Nominatim", {
        module: "LocationProvider",
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // 2. Fallback: OpenStreetMap Nominatim
    try {
      const url = new URL("https://nominatim.openstreetmap.org/search");
      url.searchParams.set("q", trimmed);
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");
      url.searchParams.set("limit", "5");

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return [];
      const items = (await res.json()) as NominatimItem[];
      return items.map((item) => ({
        formattedAddress: item.display_name,
        placeId: `osm:${item.place_id}`,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
        city:
          item.address?.city ??
          item.address?.town ??
          item.address?.village ??
          null,
        state: item.address?.state ?? null,
        country: item.address?.country ?? null,
        postalCode: item.address?.postcode ?? null,
      }));
    } catch (error) {
      logger.warn("OpenStreetMap Nominatim search failed", {
        module: "LocationProvider",
        error: error instanceof Error ? error.message : String(error),
      });
      return [];
    }
  }

  public async geocodeAddress(address: string): Promise<GeocodingResult | null> {
    const results = await this.searchAddresses(address);
    return results[0] ?? null;
  }

  public async reverseGeocode(
    lat: number,
    lng: number
  ): Promise<GeocodingResult | null> {
    if (this.geoapifyKey) {
      try {
        const url = new URL("https://api.geoapify.com/v1/geocode/reverse");
        url.searchParams.set("lat", String(lat));
        url.searchParams.set("lon", String(lng));
        url.searchParams.set("format", "json");
        url.searchParams.set("apiKey", this.geoapifyKey);

        const res = await fetch(url.toString(), {
          method: "GET",
          signal: AbortSignal.timeout(4000),
        });

        if (res.ok) {
          const data = (await res.json()) as { results?: GeoapifyResult[] };
          const first = data.results?.[0];
          if (first?.formatted) {
            return {
              formattedAddress: first.formatted,
              placeId: first.place_id ? `geoapify:${first.place_id}` : null,
              latitude: first.lat,
              longitude: first.lon,
              city: first.city ?? null,
              state: first.state ?? null,
              country: first.country ?? null,
              postalCode: first.postcode ?? null,
            };
          }
        }
      } catch (error) {
        logger.warn("Geoapify reverseGeocode failed, falling back to Nominatim", {
          module: "LocationProvider",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    try {
      const url = new URL("https://nominatim.openstreetmap.org/reverse");
      url.searchParams.set("lat", String(lat));
      url.searchParams.set("lon", String(lng));
      url.searchParams.set("format", "jsonv2");
      url.searchParams.set("addressdetails", "1");

      const res = await fetch(url.toString(), {
        method: "GET",
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(5000),
      });

      if (!res.ok) return null;
      const item = (await res.json()) as NominatimItem;
      if (!item.display_name) return null;

      return {
        formattedAddress: item.display_name,
        placeId: `osm:${item.place_id}`,
        latitude: Number(item.lat),
        longitude: Number(item.lon),
        city:
          item.address?.city ??
          item.address?.town ??
          item.address?.village ??
          null,
        state: item.address?.state ?? null,
        country: item.address?.country ?? null,
        postalCode: item.address?.postcode ?? null,
      };
    } catch (error) {
      logger.warn("OpenStreetMap Nominatim reverseGeocode failed", {
        module: "LocationProvider",
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  }
}

export const openStreetMapLocationProvider: ILocationProvider =
  new OpenStreetMapLocationProvider();

const googleGeocodingResponseSchema = z.object({
  status: z.string(),
  results: z
    .array(
      z.object({
        formatted_address: z.string(),
        place_id: z.string().optional(),
        geometry: z.object({
          location: z.object({ lat: z.number(), lng: z.number() }),
        }),
        address_components: z
          .array(
            z.object({
              long_name: z.string(),
              types: z.array(z.string()),
            })
          )
          .default([]),
      })
    )
    .default([]),
});

export class GoogleMapsLocationProvider implements ILocationProvider {
  constructor(
    private readonly apiKey =
      process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() ?? "",
    private readonly fallback: ILocationProvider =
      openStreetMapLocationProvider
  ) {}

  public isConfigured(): boolean {
    return this.fallback.isConfigured() || this.apiKey.length > 0;
  }

  public isGoogleMapsConfigured(): boolean {
    return (
      this.apiKey.length > 0 &&
      Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim())
    );
  }

  public getProviderName(): string {
    return this.apiKey
      ? "Google Maps Geocoding with OpenStreetMap fallback"
      : this.fallback.getProviderName();
  }

  public async searchAddresses(query: string): Promise<GeocodingResult[]> {
    const trimmed = query.trim();
    if (trimmed.length < 2) return [];

    if (this.apiKey) {
      try {
        const results = await this.requestGoogleGeocoding({
          address: trimmed,
        });
        if (results.length > 0) return results;
      } catch (error) {
        logger.warn("Google Maps geocoding failed; using location fallback", {
          module: "GoogleMapsLocationProvider",
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return this.fallback.searchAddresses(trimmed);
  }

  public async geocodeAddress(
    address: string
  ): Promise<GeocodingResult | null> {
    const results = await this.searchAddresses(address);
    return results[0] ?? null;
  }

  public async reverseGeocode(
    lat: number,
    lng: number
  ): Promise<GeocodingResult | null> {
    if (!isValidCoordinates(lat, lng)) return null;

    if (this.apiKey) {
      try {
        const results = await this.requestGoogleGeocoding({
          latlng: `${lat},${lng}`,
        });
        if (results.length > 0) return results[0];
      } catch (error) {
        logger.warn(
          "Google Maps reverse geocoding failed; using location fallback",
          {
            module: "GoogleMapsLocationProvider",
            error: error instanceof Error ? error.message : String(error),
          }
        );
      }
    }

    return this.fallback.reverseGeocode(lat, lng);
  }

  private async requestGoogleGeocoding(
    params: Record<string, string>
  ): Promise<GeocodingResult[]> {
    const url = new URL("https://maps.googleapis.com/maps/api/geocode/json");
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
    url.searchParams.set("key", this.apiKey);

    const response = await fetch(url, {
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) {
      throw new Error(`Google Maps returned HTTP ${response.status}.`);
    }

    const data = googleGeocodingResponseSchema.parse(await response.json());
    if (data.status === "ZERO_RESULTS") return [];
    if (data.status !== "OK") {
      throw new Error(`Google Maps geocoding status: ${data.status}.`);
    }

    return data.results.slice(0, 5).map((result) => {
      const component = (type: string) =>
        result.address_components.find((entry) => entry.types.includes(type))
          ?.long_name ?? null;

      return {
        formattedAddress: result.formatted_address,
        placeId: result.place_id ?? null,
        latitude: result.geometry.location.lat,
        longitude: result.geometry.location.lng,
        city:
          component("locality") ??
          component("postal_town") ??
          component("sublocality"),
        state: component("administrative_area_level_1"),
        country: component("country"),
        postalCode: component("postal_code"),
      };
    });
  }
}

export const googleMapsLocationProvider: GoogleMapsLocationProvider =
  new GoogleMapsLocationProvider();
