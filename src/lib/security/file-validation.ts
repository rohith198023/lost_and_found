export type AllowedImageMime = "image/jpeg" | "image/png" | "image/webp";

const ALLOWED_MIMES = new Set<string>(["image/jpeg", "image/png", "image/webp"]);

export const DEFAULT_MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MiB

export interface ValidatedImageFile {
  mimeType: AllowedImageMime;
  extension: "jpg" | "png" | "webp";
  sizeBytes: number;
}

/**
 * Verifies actual file magic bytes (not just Content-Type or filename) to prevent
 * polyglot/spoofed uploads.
 */
export function detectImageMimeFromMagicBytes(
  buffer: Buffer
): AllowedImageMime | null {
  if (buffer.length < 12) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return "image/png";
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return "image/webp";
  }

  return null;
}

export function validateImageUpload(
  buffer: Buffer,
  declaredMimeType: string,
  maxBytes = DEFAULT_MAX_UPLOAD_BYTES
): ValidatedImageFile {
  if (buffer.length === 0) {
    throw new Error("Uploaded file is empty");
  }
  if (buffer.length > maxBytes) {
    throw new Error(
      `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB`
    );
  }
  if (!ALLOWED_MIMES.has(declaredMimeType)) {
    throw new Error("Unsupported image format. Only JPEG, PNG, and WebP are allowed.");
  }
  const detectedMime = detectImageMimeFromMagicBytes(buffer);
  if (!detectedMime) {
    throw new Error("Invalid image signature. File contents do not match a valid image.");
  }
  if (detectedMime !== declaredMimeType) {
    throw new Error("Declared MIME type does not match actual image file signature.");
  }

  const extension =
    detectedMime === "image/jpeg"
      ? "jpg"
      : detectedMime === "image/png"
        ? "png"
        : "webp";

  return {
    mimeType: detectedMime,
    extension,
    sizeBytes: buffer.length,
  };
}
