-- AlterTable
ALTER TABLE "RepairSite" ADD COLUMN     "accessNote" TEXT,
ADD COLUMN     "landlord" TEXT,
ADD COLUMN     "manageType" TEXT,
ADD COLUMN     "utilityNote" TEXT;

-- CreateTable
CREATE TABLE "Lease" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "siteId" TEXT,
    "room" TEXT,
    "kind" TEXT NOT NULL DEFAULT '代管',
    "category" TEXT,
    "landlord" TEXT,
    "tenantName" TEXT NOT NULL,
    "tenantPhone" TEXT,
    "rent" INTEGER,
    "deposit" INTEGER,
    "subsidy" TEXT,
    "account" TEXT,
    "payDay" INTEGER,
    "payCycle" TEXT NOT NULL DEFAULT 'MONTHLY',
    "startDate" TIMESTAMP(3),
    "endDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "last5" TEXT,
    "note" TEXT,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Lease_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RentPayment" (
    "id" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "paidAt" TIMESTAMP(3),
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RentPayment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Lease_storeId_status_idx" ON "Lease"("storeId", "status");

-- CreateIndex
CREATE INDEX "Lease_storeId_endDate_idx" ON "Lease"("storeId", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "RentPayment_leaseId_month_key" ON "RentPayment"("leaseId", "month");

-- AddForeignKey
ALTER TABLE "Lease" ADD CONSTRAINT "Lease_siteId_fkey" FOREIGN KEY ("siteId") REFERENCES "RepairSite"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RentPayment" ADD CONSTRAINT "RentPayment_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE CASCADE ON UPDATE CASCADE;

