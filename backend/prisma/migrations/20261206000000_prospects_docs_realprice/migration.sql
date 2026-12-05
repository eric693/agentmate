-- CreateEnum
CREATE TYPE "ProspectStatus" AS ENUM ('NEW', 'CONTACTING', 'VISITED', 'SIGNED', 'LOST');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "realPriceCities" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "ListingDocument" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "listingId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mime" TEXT NOT NULL,
    "note" TEXT,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ListingDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Prospect" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "agentId" TEXT,
    "ownerName" TEXT NOT NULL,
    "phone" TEXT,
    "dealType" "DealType" NOT NULL DEFAULT 'SALE',
    "propertyType" "PropertyType",
    "city" TEXT,
    "district" TEXT,
    "address" TEXT,
    "community" TEXT,
    "expectedPrice" DECIMAL(14,2),
    "source" TEXT,
    "status" "ProspectStatus" NOT NULL DEFAULT 'NEW',
    "nextAt" TIMESTAMP(3),
    "lastContactAt" TIMESTAMP(3),
    "note" TEXT,
    "listingId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Prospect_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProspectLog" (
    "id" TEXT NOT NULL,
    "prospectId" TEXT NOT NULL,
    "userId" TEXT,
    "method" TEXT,
    "content" TEXT NOT NULL,
    "nextAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProspectLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RealPrice" (
    "id" TEXT NOT NULL,
    "kind" "DealType" NOT NULL,
    "city" TEXT NOT NULL,
    "district" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "road" TEXT,
    "transDate" TIMESTAMP(3) NOT NULL,
    "buildingType" TEXT,
    "mainUse" TEXT,
    "floor" TEXT,
    "totalFloors" INTEGER,
    "builtYear" INTEGER,
    "ping" DECIMAL(10,2),
    "rooms" INTEGER,
    "halls" INTEGER,
    "baths" INTEGER,
    "totalPrice" BIGINT NOT NULL,
    "unitPrice" INTEGER,
    "parkingPrice" INTEGER,
    "elevator" BOOLEAN,
    "note" TEXT,
    "season" TEXT NOT NULL,

    CONSTRAINT "RealPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ListingDocument_listingId_idx" ON "ListingDocument"("listingId");

-- CreateIndex
CREATE INDEX "Prospect_storeId_status_idx" ON "Prospect"("storeId", "status");

-- CreateIndex
CREATE INDEX "RealPrice_city_district_kind_transDate_idx" ON "RealPrice"("city", "district", "kind", "transDate");

-- CreateIndex
CREATE INDEX "RealPrice_road_idx" ON "RealPrice"("road");

-- AddForeignKey
ALTER TABLE "ListingDocument" ADD CONSTRAINT "ListingDocument_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ListingDocument" ADD CONSTRAINT "ListingDocument_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Prospect" ADD CONSTRAINT "Prospect_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectLog" ADD CONSTRAINT "ProspectLog_prospectId_fkey" FOREIGN KEY ("prospectId") REFERENCES "Prospect"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProspectLog" ADD CONSTRAINT "ProspectLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

