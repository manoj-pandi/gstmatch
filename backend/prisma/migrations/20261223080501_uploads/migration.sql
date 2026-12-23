-- CreateEnum
CREATE TYPE "PeriodStatus" AS ENUM ('draft', 'ready', 'matching', 'done', 'failed');

-- CreateEnum
CREATE TYPE "SourceFileKind" AS ENUM ('gstr2b', 'purchase');

-- CreateEnum
CREATE TYPE "SourceFileStatus" AS ENUM ('staged', 'saved');

-- CreateEnum
CREATE TYPE "Gstr2bSection" AS ENUM ('b2b', 'b2ba', 'cdnr');

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "purchaseMapping" JSONB;

-- CreateTable
CREATE TABLE "periods" (
    "id" UUID NOT NULL,
    "clientId" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "status" "PeriodStatus" NOT NULL DEFAULT 'draft',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "source_files" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "kind" "SourceFileKind" NOT NULL,
    "status" "SourceFileStatus" NOT NULL DEFAULT 'saved',
    "originalName" VARCHAR(255) NOT NULL,
    "size" INTEGER NOT NULL,
    "rowCount" INTEGER NOT NULL DEFAULT 0,
    "warningCount" INTEGER NOT NULL DEFAULT 0,
    "mapping" JSONB,
    "details" JSONB,
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "source_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "gstr2b_invoices" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "sourceFileId" UUID NOT NULL,
    "section" "Gstr2bSection" NOT NULL,
    "supplierGstin" VARCHAR(15) NOT NULL,
    "supplierName" VARCHAR(200),
    "documentNo" VARCHAR(50) NOT NULL,
    "documentDate" DATE NOT NULL,
    "documentType" VARCHAR(20),
    "originalDocumentNo" VARCHAR(50),
    "originalDocumentDate" DATE,
    "placeOfSupply" VARCHAR(2),
    "reverseCharge" BOOLEAN NOT NULL DEFAULT false,
    "itcAvailable" BOOLEAN NOT NULL DEFAULT true,
    "itcReason" VARCHAR(200),
    "taxableValue" DECIMAL(14,2) NOT NULL,
    "igst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cess" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "invoiceValue" DECIMAL(14,2),
    "supplierFiledOn" DATE,
    "supplierPeriod" CHAR(7),
    "sourceRow" INTEGER,

    CONSTRAINT "gstr2b_invoices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_bills" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "sourceFileId" UUID NOT NULL,
    "sourceRow" INTEGER NOT NULL,
    "supplierGstin" VARCHAR(30),
    "supplierName" VARCHAR(200),
    "invoiceNo" VARCHAR(50),
    "invoiceDate" DATE,
    "taxableValue" DECIMAL(14,2),
    "igst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "sgst" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "cess" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total" DECIMAL(14,2),
    "problems" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_staging" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "sourceFileId" UUID NOT NULL,
    "headerRow" INTEGER NOT NULL,
    "headers" JSONB NOT NULL,
    "rows" JSONB NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "purchase_staging_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "periods_clientId_month_key" ON "periods"("clientId", "month");

-- CreateIndex
CREATE INDEX "source_files_periodId_kind_idx" ON "source_files"("periodId", "kind");

-- CreateIndex
CREATE INDEX "source_files_status_uploadedAt_idx" ON "source_files"("status", "uploadedAt");

-- CreateIndex
CREATE INDEX "gstr2b_invoices_periodId_supplierGstin_idx" ON "gstr2b_invoices"("periodId", "supplierGstin");

-- CreateIndex
CREATE INDEX "gstr2b_invoices_sourceFileId_idx" ON "gstr2b_invoices"("sourceFileId");

-- CreateIndex
CREATE INDEX "purchase_bills_periodId_supplierGstin_idx" ON "purchase_bills"("periodId", "supplierGstin");

-- CreateIndex
CREATE INDEX "purchase_bills_sourceFileId_idx" ON "purchase_bills"("sourceFileId");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_staging_sourceFileId_key" ON "purchase_staging"("sourceFileId");

-- CreateIndex
CREATE INDEX "purchase_staging_ownerId_idx" ON "purchase_staging"("ownerId");

-- CreateIndex
CREATE INDEX "purchase_staging_expiresAt_idx" ON "purchase_staging"("expiresAt");

-- AddForeignKey
ALTER TABLE "periods" ADD CONSTRAINT "periods_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "source_files" ADD CONSTRAINT "source_files_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gstr2b_invoices" ADD CONSTRAINT "gstr2b_invoices_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "gstr2b_invoices" ADD CONSTRAINT "gstr2b_invoices_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_staging" ADD CONSTRAINT "purchase_staging_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_staging" ADD CONSTRAINT "purchase_staging_sourceFileId_fkey" FOREIGN KEY ("sourceFileId") REFERENCES "source_files"("id") ON DELETE CASCADE ON UPDATE CASCADE;
