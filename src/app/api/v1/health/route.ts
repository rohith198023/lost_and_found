import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { geminiProvider } from "@/server/integrations/gemini-provider";
import { googleMapsLocationProvider } from "@/server/integrations/maps-provider";
import { emailProvider } from "@/server/integrations/email-provider";
import { withApiHandler } from "@/server/middleware/api-handler";

export const GET = withApiHandler(async (_req, ctx) => {
  let dbHealthy = false;
  let dbLatencyMs: number | null = null;
  const start = Date.now();

  try {
    await prisma.$queryRaw`SELECT 1`;
    dbHealthy = true;
    dbLatencyMs = Date.now() - start;
  } catch {
    dbHealthy = false;
  }

  const status = dbHealthy ? "healthy" : "degraded";
  return NextResponse.json(
    {
      status,
      timestamp: new Date().toISOString(),
      correlationId: ctx.correlationId,
      services: {
        database: {
          healthy: dbHealthy,
          latencyMs: dbLatencyMs,
        },
        geminiAI: {
          configured: geminiProvider.isConfigured(),
          provider: geminiProvider.getProviderName(),
        },
        locationService: {
          configured: googleMapsLocationProvider.isConfigured(),
          provider: googleMapsLocationProvider.getProviderName(),
          googleMapsConfigured: googleMapsLocationProvider.isGoogleMapsConfigured(),
        },
        email: {
          configured: emailProvider.isConfigured(),
        },
      },
    },
    { status: dbHealthy ? 200 : 503 }
  );
});
