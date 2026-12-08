ALTER TABLE "Item"
ADD COLUMN "submissionKey" TEXT,
ADD COLUMN "submissionFingerprint" TEXT;

CREATE UNIQUE INDEX "Item_ownerId_submissionKey_key"
ON "Item"("ownerId", "submissionKey");
