import { NextRequest, NextResponse } from "next/server";
import {
  ForbiddenError,
  UnauthorizedError,
  handleApiError,
} from "@/lib/utilities/errors";
import { generateCorrelationId } from "@/lib/security/tokens";
import {
  getSessionUser,
  type AuthenticatedUser,
} from "@/server/middleware/session";
import { checkRateLimit } from "@/server/middleware/rate-limit";

export interface ApiContext {
  correlationId: string;
  ipAddress: string;
  userAgent: string;
  user: AuthenticatedUser | null;
}

export interface ApiHandlerOptions {
  requireAuth?: boolean;
  requireAdmin?: boolean;
  rateLimit?: {
    bucket: string;
    limit: number;
    windowMs: number;
  };
}

export function getClientIp(req: NextRequest): string {
  const trustedProxyHops = Number(process.env.TRUSTED_PROXY_HOPS ?? "1");
  if (!Number.isSafeInteger(trustedProxyHops) || trustedProxyHops < 0) {
    throw new Error("TRUSTED_PROXY_HOPS must be a non-negative integer.");
  }
  if (trustedProxyHops === 0) return "unknown";

  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const addresses = forwarded
      .split(",")
      .map((address) => address.trim())
      .filter(Boolean);
    const clientIndex = addresses.length - trustedProxyHops;
    if (clientIndex >= 0) return addresses[clientIndex] ?? "unknown";
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}

export function withApiHandler<TParams = Record<string, string>>(
  handler: (
    req: NextRequest,
    ctx: ApiContext,
    params: TParams
  ) => Promise<NextResponse>,
  options: ApiHandlerOptions = {}
) {
  return async (
    req: NextRequest,
    routeContext?: { params: Promise<TParams> }
  ): Promise<NextResponse> => {
    const correlationId =
      req.headers.get("x-correlation-id") ?? generateCorrelationId();
    const userAgent = req.headers.get("user-agent") ?? "unknown";

    try {
      const ipAddress = getClientIp(req);
      if (options.rateLimit) {
        await checkRateLimit({
          key: `${options.rateLimit.bucket}:${ipAddress}`,
          limit: options.rateLimit.limit,
          windowMs: options.rateLimit.windowMs,
        });
      }

      const user = await getSessionUser();

      if ((options.requireAuth || options.requireAdmin) && !user) {
        throw new UnauthorizedError("Authentication required");
      }

      if (options.requireAdmin && user?.role !== "ADMIN") {
        throw new ForbiddenError("Administrator access required");
      }

      const params = routeContext?.params
        ? await routeContext.params
        : ({} as TParams);

      const response = await handler(
        req,
        { correlationId, ipAddress, userAgent, user },
        params
      );
      response.headers.set("x-correlation-id", correlationId);
      return response;
    } catch (error) {
      return handleApiError(error, correlationId);
    }
  };
}
