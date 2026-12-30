-- AlterEnum
ALTER TYPE "SourceFileKind" ADD VALUE 'bill';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "SourceFileStatus" ADD VALUE 'reading';
ALTER TYPE "SourceFileStatus" ADD VALUE 'review';
ALTER TYPE "SourceFileStatus" ADD VALUE 'unreadable';

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "aiDemoAcknowledgedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "bill_readings" (
    "sourceFileId" UUID NOT NULL,
    "fields" JSONB,
    "autoChecked" BOOLEAN NOT NULL DEFAULT false,
    "confirmedAt" TIMESTAMP(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "error" VARCHAR(300),
    "readAt" TIMESTAMP(3),

    CONSTRAINT "bill_readings_pkey" PRIMARY KEY ("sourceFileId")
);

-- CreateTable
CREATE TABLE "bill_files" (
    "sourceFileId" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "mimeType" VARCHAR(50) NOT NULL,
    "pages" INTEGER NOT NULL DEFAULT 1,
    "data" BYTEA NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "bill_files_pkey" PRIMARY KEY ("sourceFileId")
);

-- CreateTable
CREATE TABLE "bill_corrections" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "sourceFileId" UUID,
    "userId" UUID NOT NULL,
    "field" VARCHAR(40) NOT NULL,
    "aiValue" VARCHAR(300),
    "finalValue" VARCHAR(300),
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bill_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bill_files_expiresAt_idx" ON "bill_files"("expiresAt");

-- CreateIndex
CREATE INDEX "bill_corrections_sourceFileId_idx" ON "bill_corrections"("sourceFileId");

-- CreateIndex
CREATE INDEX "bill_corrections_periodId_idx" ON "bill_corrections"("periodId");

-- AddForeignKey
ALTER TABLE "bill_readings" ADD CONSTRAINT "bill_readings_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_files" ADD CONSTRAINT "bill_files_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_files" ADD CONSTRAINT "bill_files_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_corrections" ADD CONSTRAINT "bill_corrections_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_corrections" ADD CONSTRAINT "bill_corrections_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bill_corrections" ADD CONSTRAINT "bill_corrections_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
