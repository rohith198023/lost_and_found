import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import sharp from "sharp";
import type { AllowedImageMime } from "@/lib/security/file-validation";

export interface StoredImageResult {
  storageKey: string;
  buffer: Buffer;
  mimeType: "image/webp";
  sizeBytes: number;
  width: number;
  height: number;
}

export interface IStorageProvider {
  saveOptimizedImage(
    rawBuffer: Buffer,
    _mimeType: AllowedImageMime
  ): Promise<StoredImageResult>;
  readImage(storageKey: string): Promise<Buffer | null>;
  deleteImage(storageKey: string): Promise<void>;
}

export class LocalSecureStorageProvider implements IStorageProvider {
  private readonly baseDir: string;

  constructor() {
    const configured = process.env.UPLOAD_DIR?.trim() || "uploads";
    this.baseDir = path.join(/*turbopackIgnore: true*/ process.cwd(), configured);
  }

  private resolveSafePath(storageKey: string): string {
    const cleanKey = path.basename(storageKey);
    const fullPath = path.resolve(this.baseDir, cleanKey);
    if (!fullPath.startsWith(this.baseDir)) {
      throw new Error("Invalid storage key path");
    }
    return fullPath;
  }

  public async saveOptimizedImage(
    rawBuffer: Buffer
  ): Promise<StoredImageResult> {
    await fs.mkdir(this.baseDir, { recursive: true });

    // Re-encode through sharp to strip EXIF/GPS metadata & neutralize polyglots
    const processed = await sharp(rawBuffer)
      .rotate() // auto-orient based on EXIF before stripping
      .resize({ width: 1600, height: 1600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer({ resolveWithObject: true });

    const storageKey = `${crypto.randomUUID()}.webp`;
    const filePath = this.resolveSafePath(storageKey);
    await fs.writeFile(filePath, processed.data);

    return {
      storageKey,
      buffer: processed.data,
      mimeType: "image/webp",
      sizeBytes: processed.data.length,
      width: processed.info.width,
      height: processed.info.height,
    };
  }

  public async readImage(storageKey: string): Promise<Buffer | null> {
    try {
      const filePath = this.resolveSafePath(storageKey);
      return await fs.readFile(filePath);
    } catch {
      return null;
    }
  }

  public async deleteImage(storageKey: string): Promise<void> {
    try {
      const filePath = this.resolveSafePath(storageKey);
      await fs.unlink(filePath);
    } catch {
      // Ignore missing files
    }
  }
}

export const storageProvider: IStorageProvider = new LocalSecureStorageProvider();
