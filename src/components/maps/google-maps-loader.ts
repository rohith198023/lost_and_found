import { importLibrary, setOptions } from "@googlemaps/js-api-loader";

let mapsLibraryPromise: Promise<google.maps.MapsLibrary> | null = null;
const authFailureListeners = new Set<() => void>();

function installAuthFailureHandler(): void {
  if (typeof window === "undefined") return;
  const mapsWindow = window as Window & { gm_authFailure?: () => void };
  if (mapsWindow.gm_authFailure) return;

  mapsWindow.gm_authFailure = () => {
    for (const listener of authFailureListeners) listener();
  };
}

export function subscribeToGoogleMapsAuthFailure(
  listener: () => void
): () => void {
  installAuthFailureHandler();
  authFailureListeners.add(listener);
  return () => authFailureListeners.delete(listener);
}

export function loadGoogleMapsLibrary(): Promise<google.maps.MapsLibrary> {
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) {
    return Promise.reject(
      new Error("Google Maps JavaScript API key is not configured.")
    );
  }

  if (!mapsLibraryPromise) {
    installAuthFailureHandler();
    setOptions({
      key: apiKey,
      v: "weekly",
      authReferrerPolicy: "origin",
    });
    mapsLibraryPromise = importLibrary("maps").catch((error: unknown) => {
      mapsLibraryPromise = null;
      throw error;
    });
  }

  return mapsLibraryPromise;
}
