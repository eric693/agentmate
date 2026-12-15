-- AlterTable
ALTER TABLE "User" ADD COLUMN     "smsRentRemind" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "Lease" ADD COLUMN     "dealId" TEXT;

-- CreateIndex
CREATE INDEX "Lease_dealId_idx" ON "Lease"("dealId");
