import { NextResponse } from "next/server";
import { z } from "zod";
import { withApiHandler } from "@/server/middleware/api-handler";
import { googleMapsLocationProvider } from "@/server/integrations/maps-provider";

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const GET = withApiHandler(
  async (req) => {
    const url = new URL(req.url);
    const { lat, lng } = querySchema.parse({
      lat: url.searchParams.get("lat"),
      lng: url.searchParams.get("lng"),
    });

    const result = await googleMapsLocationProvider.reverseGeocode(lat, lng);
    return NextResponse.json({ result });
  },
  {
    rateLimit: { bucket: "location-reverse", limit: 30, windowMs: 60_000 },
  }
);
