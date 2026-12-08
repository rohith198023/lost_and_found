import { NextResponse } from "next/server";
import { prisma } from "@/lib/database/prisma";
import {
  BadRequestError,
  ForbiddenError,
  NotFoundError,
} from "@/lib/utilities/errors";
import {
  DEFAULT_MAX_UPLOAD_BYTES,
  validateImageUpload,
} from "@/lib/security/file-validation";
import { withApiHandler } from "@/server/middleware/api-handler";
import { storageProvider } from "@/server/integrations/storage-provider";
import { enrichItemWithAIAndRunMatching } from "@/server/modules/items/item.service";

export const POST = withApiHandler(
  async (req, ctx) => {
    const formData = await req.formData();
    const file = formData.get("file");
    const itemId = formData.get("itemId");
    const isPrimary = formData.get("isPrimary") === "true";

    if (typeof itemId !== "string" || !itemId.trim()) {
      throw new BadRequestError("itemId is required.");
    }

    const item = await prisma.item.findUnique({
      where: { id: itemId },
      select: { id: true, ownerId: true, _count: { select: { images: true } } },
    });

    if (!item) {
      throw new NotFoundError("Item not found.");
    }

    if (item.ownerId !== ctx.user!.id && ctx.user!.role !== "ADMIN") {
      throw new ForbiddenError("You can only upload images to your own items.");
    }

    if (item._count.images >= 6) {
      throw new BadRequestError("Maximum of 6 images per item allowed.");
    }

    if (!(file instanceof File)) {
      throw new BadRequestError("Image file is required.");
    }

    const maxBytes =
      Number(process.env.MAX_UPLOAD_SIZE_BYTES) || DEFAULT_MAX_UPLOAD_BYTES;
    const rawBuffer = Buffer.from(await file.arrayBuffer());

    let validated;
    try {
      validated = validateImageUpload(rawBuffer, file.type, maxBytes);
    } catch (err) {
      throw new BadRequestError(
        err instanceof Error ? err.message : "Invalid image upload."
      );
    }

    const stored = await storageProvider.saveOptimizedImage(
      rawBuffer,
      validated.mimeType
    );

    const image = await prisma.itemImage.create({
      data: {
        itemId: item.id,
        storageKey: stored.storageKey,
        url: `/api/v1/images/${stored.storageKey}`,
        mimeType: stored.mimeType,
        sizeBytes: stored.sizeBytes,
        width: stored.width,
        height: stored.height,
        isPrimary: isPrimary || item._count.images === 0,
      },
    });

    // Re-run AI vision analysis & matching asynchronously
    void enrichItemWithAIAndRunMatching(item.id, ctx.correlationId);

    return NextResponse.json({ image }, { status: 201 });
  },
  {
    requireAuth: true,
    rateLimit: { bucket: "image-upload", limit: 30, windowMs: 60_000 },
  }
);
