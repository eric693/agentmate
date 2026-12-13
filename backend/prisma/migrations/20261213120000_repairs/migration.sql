-- CreateEnum
CREATE TYPE "RepairKind" AS ENUM ('LONG', 'DAILY');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "repairToken" TEXT;

-- CreateTable
CREATE TABLE "RepairSite" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "kind" "RepairKind" NOT NULL DEFAULT 'LONG',
    "name" TEXT NOT NULL,
    "address" TEXT,
    "rooms" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RepairSite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RepairCase" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "caseNo" TEXT NOT NULL,
    "kind" "RepairKind" NOT NULL DEFAULT 'LONG',
    "siteId" TEXT,
    "address" TEXT,
    "location" TEXT,
    "description" TEXT NOT NULL,
    "urgency" TEXT NOT NULL DEFAULT 'MID',
    "reporter" TEXT,
    "reporterPhone" TEXT,
    "trade" TEXT,
    "assignee" TEXT,
    "assigneePhone" TEXT,
    "scheduledAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),
    "photos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "result" TEXT,
    "accepted" BOOLEAN NOT NULL DEFAULT false,
    "liability" TEXT,
    "cost" DECIMAL(12,0),
    "quote" DECIMAL(12,0),
    "donePhotos" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "billed" BOOLEAN NOT NULL DEFAULT false,
    "billedAt" TIMESTAMP(3),
    "billItems" JSONB,
    "note" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepairCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SpareLog" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "type" TEXT NOT NULL DEFAULT 'IN',
    "category" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "unitPrice" DECIMAL(12,0),
    "taker" TEXT,
    "location" TEXT,
    "caseNo" TEXT,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SpareLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "RepairSite_storeId_kind_name_key" ON "RepairSite"("storeId", "kind", "name");

-- CreateIndex
CREATE INDEX "RepairCase_storeId_status_idx" ON "RepairCase"("storeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "RepairCase_storeId_caseNo_key" ON "RepairCase"("storeId", "caseNo");

-- CreateIndex
CREATE INDEX "SpareLog_storeId_date_idx" ON "SpareLog"("storeId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "User_repairToken_key" ON "User"("repairToken");

-- AddForeignKey
ALTER TABLE "RepairCase" ADD CONSTRAINT "RepairCase_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "RepairSite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

