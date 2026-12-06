-- AlterTable
ALTER TABLE "User" ADD COLUMN     "watermark" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "watermarkText" TEXT;

-- CreateTable
CREATE TABLE "MandateSign" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "terms" JSONB NOT NULL,
    "ownerName" TEXT NOT NULL,
    "ownerPhone" TEXT,
    "signerName" TEXT,
    "signerIdNo" TEXT,
    "signedAt" TIMESTAMP(3),
    "signIp" TEXT,
    "signUa" TEXT,
    "documentId" TEXT,
    "createdById" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MandateSign_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MandateSign_token_key" ON "MandateSign"("token");

-- CreateIndex
CREATE INDEX "MandateSign_listingId_idx" ON "MandateSign"("listingId");

-- AddForeignKey
ALTER TABLE "MandateSign" ADD CONSTRAINT "MandateSign_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MandateSign" ADD CONSTRAINT "MandateSign_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

