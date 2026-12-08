import { NextResponse } from "next/server";
import { withApiHandler } from "@/server/middleware/api-handler";
import { googleMapsLocationProvider } from "@/server/integrations/maps-provider";

export const GET = withApiHandler(
  async (req) => {
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? "";
    if (q.trim().length < 2) {
      return NextResponse.json({ results: [] });
    }
    const results = await googleMapsLocationProvider.searchAddresses(q);
    return NextResponse.json({
      provider: googleMapsLocationProvider.getProviderName(),
      results,
    });
  },
  {
    rateLimit: { bucket: "location-search", limit: 30, windowMs: 60_000 },
  }
);
