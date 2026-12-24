-- CreateEnum
CREATE TYPE "MatchRunStatus" AS ENUM ('queued', 'running', 'done', 'failed');

-- CreateEnum
CREATE TYPE "MatchBucket" AS ENUM ('matched', 'mismatch', 'missing_in_2b', 'only_in_2b');

-- CreateEnum
CREATE TYPE "MatchConfidence" AS ENUM ('high', 'medium');

-- CreateTable
CREATE TABLE "match_runs" (
    "id" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "status" "MatchRunStatus" NOT NULL DEFAULT 'queued',
    "engineVersion" VARCHAR(20) NOT NULL,
    "step" VARCHAR(20) NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "stale" BOOLEAN NOT NULL DEFAULT false,
    "error" VARCHAR(300),
    "totals" JSONB,
    "counts" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "match_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "match_results" (
    "id" UUID NOT NULL,
    "runId" UUID NOT NULL,
    "periodId" UUID NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "bucket" "MatchBucket" NOT NULL,
    "ruleMatched" VARCHAR(20) NOT NULL,
    "confidence" "MatchConfidence" NOT NULL,
    "purchaseBillId" UUID,
    "gstr2bInvoiceId" UUID,
    "supplierGstin" VARCHAR(30),
    "supplierName" VARCHAR(200),
    "invoiceNo" VARCHAR(50),
    "invoiceDate" DATE,
    "bookTax" DECIMAL(14,2),
    "portalTax" DECIMAL(14,2),
    "amountAtRisk" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "counted" BOOLEAN NOT NULL DEFAULT true,
    "flags" JSONB NOT NULL DEFAULT '[]',
    "reasonText" TEXT NOT NULL,
    "supplierMessage" TEXT,

    CONSTRAINT "match_results_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "match_runs_periodId_createdAt_idx" ON "match_runs"("periodId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "match_results_runId_sortOrder_idx" ON "match_results"("runId", "sortOrder");

-- CreateIndex
CREATE INDEX "match_results_periodId_bucket_idx" ON "match_results"("periodId", "bucket");

-- AddForeignKey
ALTER TABLE "match_runs" ADD CONSTRAINT "match_runs_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_runId_fkey" FOREIGN KEY ("runId") REFERENCES "match_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_periodId_fkey" FOREIGN KEY ("periodId") REFERENCES "periods"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_purchaseBillId_fkey" FOREIGN KEY ("purchaseBillId") REFERENCES "purchase_bills"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "match_results" ADD CONSTRAINT "match_results_gstr2bInvoiceId_fkey" FOREIGN KEY ("gstr2bInvoiceId") REFERENCES "gstr2b_invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;
