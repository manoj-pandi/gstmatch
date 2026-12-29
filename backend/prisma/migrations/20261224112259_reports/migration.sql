-- AlterTable
ALTER TABLE "match_results" ADD COLUMN     "flagCodes" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "share_links" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "createdById" UUID NOT NULL,
    "tokenHash" CHAR(64) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "lastViewedAt" TIMESTAMP(3),
    "viewCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "share_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "share_links_tokenHash_key" ON "share_links"("tokenHash");

-- CreateIndex
CREATE INDEX "share_links_periodId_idx" ON "share_links"("periodId");

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "share_links" ADD CONSTRAINT "share_links_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill: results written before this migration get their flag codes from the flags JSON.
UPDATE "match_results"
SET "flagCodes" = ARRAY(SELECT jsonb_array_elements("flags") ->> 'code')
WHERE jsonb_typeof("flags") = 'array' AND jsonb_array_length("flags") > 0;
