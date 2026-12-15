-- AlterTable
ALTER TABLE "Listing" ADD COLUMN     "sourceUrl" TEXT;

-- AlterTable
ALTER TABLE "Prospect" ADD COLUMN     "sourceData" JSONB,
ADD COLUMN     "sourceUrl" TEXT;
