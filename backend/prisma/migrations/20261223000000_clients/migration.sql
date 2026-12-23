-- AlterTable
ALTER TABLE "users" ADD COLUMN     "currentClientId" UUID;

-- CreateTable
CREATE TABLE "clients" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "gstin" CHAR(15) NOT NULL,
    "stateCode" CHAR(2) NOT NULL,
    "pan" CHAR(10) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "clients_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "clients_ownerId_createdAt_idx" ON "clients"("ownerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "clients_ownerId_gstin_key" ON "clients"("ownerId", "gstin");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_currentClientId_fkey" FOREIGN KEY ("currentClientId") REFERENCES "clients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clients" ADD CONSTRAINT "clients_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

