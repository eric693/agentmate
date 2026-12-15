-- AlterTable
ALTER TABLE "MandateSign" ADD COLUMN     "events" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "firstViewedAt" TIMESTAMP(3),
ADD COLUMN     "otpAttempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "otpExpiresAt" TIMESTAMP(3),
ADD COLUMN     "otpHash" TEXT,
ADD COLUMN     "otpSendCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "otpSentAt" TIMESTAMP(3),
ADD COLUMN     "otpSkipReason" TEXT,
ADD COLUMN     "otpVerifiedAt" TIMESTAMP(3),
ADD COLUMN     "pdfHash" TEXT,
ADD COLUMN     "requireOtp" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "reviewWaived" BOOLEAN NOT NULL DEFAULT false;
