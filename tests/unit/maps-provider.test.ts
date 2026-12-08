import { afterEach, describe, expect, it, vi } from "vitest";
import {
  GoogleMapsLocationProvider,
  type GeocodingResult,
  type ILocationProvider,
} from "@/server/integrations/maps-provider";

const fallbackResult: GeocodingResult = {
  formattedAddress: "Seattle, Washington, United States",
  placeId: "osm:123",
  latitude: 47.6062,
  longitude: -122.3321,
  city: "Seattle",
  state: "Washington",
  country: "United States",
  postalCode: null,
};

function createFallback(): ILocationProvider {
  return {
    isConfigured: () => true,
    getProviderName: () => "OpenStreetMap fallback",
    geocodeAddress: vi.fn().mockResolvedValue(fallbackResult),
    reverseGeocode: vi.fn().mockResolvedValue(fallbackResult),
    searchAddresses: vi.fn().mockResolvedValue([fallbackResult]),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Google Maps location provider", () => {
  it("maps Google geocoding results into the shared location shape", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "OK",
          results: [
            {
              formatted_address: "Seattle, WA, USA",
              place_id: "google-place-123",
              geometry: { location: { lat: 47.6062, lng: -122.3321 } },
              address_components: [
                { long_name: "Seattle", types: ["locality"] },
                {
                  long_name: "Washington",
                  types: ["administrative_area_level_1"],
                },
                { long_name: "United States", types: ["country"] },
              ],
            },
          ],
        }),
        { status: 200 }
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    const fallback = createFallback();
    const provider = new GoogleMapsLocationProvider("test-server-key", fallback);

    await expect(provider.searchAddresses("Seattle")).resolves.toEqual([
      {
        formattedAddress: "Seattle, WA, USA",
        placeId: "google-place-123",
        latitude: 47.6062,
        longitude: -122.3321,
        city: "Seattle",
        state: "Washington",
        country: "United States",
        postalCode: null,
      },
    ]);

    const requestUrl = new URL(fetchMock.mock.calls[0][0] as string);
    expect(requestUrl.searchParams.get("address")).toBe("Seattle");
    expect(requestUrl.searchParams.get("key")).toBe("test-server-key");
    expect(fallback.searchAddresses).not.toHaveBeenCalled();
  });

  it("falls back when Google returns no results", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ status: "ZERO_RESULTS", results: [] }), {
          status: 200,
        })
      )
    );
    const fallback = createFallback();
    const provider = new GoogleMapsLocationProvider("test-server-key", fallback);

    await expect(provider.searchAddresses("Somewhere")).resolves.toEqual([
      fallbackResult,
    ]);
    expect(fallback.searchAddresses).toHaveBeenCalledWith("Somewhere");
  });

  it("rejects invalid reverse-geocode coordinates without making a request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const provider = new GoogleMapsLocationProvider(
      "test-server-key",
      createFallback()
    );

    await expect(provider.reverseGeocode(91, 0)).resolves.toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
