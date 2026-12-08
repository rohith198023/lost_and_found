import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import { withApiHandler } from "@/server/middleware/api-handler";
import {
  buildPaginatedResult,
  parsePagination,
} from "@/lib/utilities/pagination";
import { serializeMatchItemForViewer } from "@/server/modules/matching/match-view";

export const GET = withApiHandler(
  async (req, ctx) => {
    const url = new URL(req.url);
    const pagination = parsePagination(
      url.searchParams.get("page"),
      url.searchParams.get("limit"),
      20,
      50
    );
    const tier = url.searchParams.get("tier");

    const where = {
      ...(ctx.user!.role !== "ADMIN"
        ? {
            OR: [
              { lostItem: { ownerId: ctx.user!.id } },
              { foundItem: { ownerId: ctx.user!.id } },
            ],
          }
        : {}),
      ...(tier ? { categoryTier: tier as "STRONG" | "PROMISING" | "WEAK" } : {}),
      status: { not: "DISMISSED" as const },
    };

    const [matches, total] = await Promise.all([
      prisma.match.findMany({
        where,
        include: {
          lostItem: {
            select: {
              id: true,
              ownerId: true,
              title: true,
              description: true,
              brand: true,
              model: true,
              color: true,
              locationDescription: true,
              location: {
                select: { city: true, state: true, country: true },
              },
              eventAt: true,
              status: true,
              category: { select: { name: true } },
              images: { take: 1, select: { url: true } },
            },
          },
          foundItem: {
            select: {
              id: true,
              ownerId: true,
              title: true,
              description: true,
              brand: true,
              model: true,
              color: true,
              locationDescription: true,
              location: {
                select: { city: true, state: true, country: true },
              },
              eventAt: true,
              status: true,
              category: { select: { name: true } },
              images: { take: 1, select: { url: true } },
            },
          },
          evidences: true,
          verificationRequests: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { id: true, status: true, aiRecommendation: true },
          },
          recovery: {
            select: { id: true, status: true },
          },
        },
        orderBy: { confidenceScore: "desc" },
        skip: pagination.skip,
        take: pagination.limit,
      }),
      prisma.match.count({ where }),
    ]);

    const viewer = ctx.user!;
    const visibleMatches = matches.map((match) => ({
      ...match,
      lostItem: serializeMatchItemForViewer(match.lostItem, viewer),
      foundItem: serializeMatchItemForViewer(match.foundItem, viewer),
    }));

    return NextResponse.json(
      buildPaginatedResult(visibleMatches, total, pagination)
    );
  },
  { requireAuth: true }
);
