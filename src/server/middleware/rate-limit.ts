import { createHash } from "node:crypto";
import { prisma } from "@/lib/database/prisma";
import { RateLimitError } from "@/lib/utilities/errors";

interface RateLimitBucket {
  count: number;
  resetAt: Date;
}

export interface RateLimitConfig {
  key: string;
  limit: number;
  windowMs: number;
}

let requestsSinceCleanup = 0;

export async function checkRateLimit({
  key,
  limit,
  windowMs,
}: RateLimitConfig): Promise<void> {
  const bucketKey = createHash("sha256").update(key).digest("hex");
  const [bucket] = await prisma.$queryRaw<RateLimitBucket[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (
      ${bucketKey},
      1,
      CURRENT_TIMESTAMP + (${windowMs} * INTERVAL '1 millisecond')
    )
    ON CONFLICT ("key") DO UPDATE
    SET
      "count" = CASE
        WHEN "RateLimitBucket"."resetAt" <= CURRENT_TIMESTAMP THEN 1
        ELSE LEAST("RateLimitBucket"."count" + 1, ${limit + 1})
      END,
      "resetAt" = CASE
        WHEN "RateLimitBucket"."resetAt" <= CURRENT_TIMESTAMP THEN EXCLUDED."resetAt"
        ELSE "RateLimitBucket"."resetAt"
      END
    RETURNING "count", "resetAt"
  `;

  if (!bucket) {
    throw new Error("Rate limit storage did not return a bucket.");
  }

  requestsSinceCleanup += 1;
  if (requestsSinceCleanup >= 500) {
    requestsSinceCleanup = 0;
    await prisma.$executeRaw`
      DELETE FROM "RateLimitBucket"
      WHERE "resetAt" <= CURRENT_TIMESTAMP
    `;
  }

  if (bucket.count > limit) {
    throw new RateLimitError(
      `Rate limit exceeded. Try again in ${Math.ceil(
        (bucket.resetAt.getTime() - Date.now()) / 1000
      )} seconds.`
    );
  }
}
