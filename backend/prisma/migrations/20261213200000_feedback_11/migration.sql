-- 店家設定：LINE 官方帳號自動回覆、簡訊
ALTER TABLE "User" ADD COLUMN "lineAutoReply" TEXT;
ALTER TABLE "User" ADD COLUMN "smsShowingConfirm" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "User" ADD COLUMN "smsShowingRemind" BOOLEAN NOT NULL DEFAULT false;

-- 屋主：身分證、地址自動分區
ALTER TABLE "Owner" ADD COLUMN "idNo" TEXT;
ALTER TABLE "Owner" ADD COLUMN "city" TEXT;
ALTER TABLE "Owner" ADD COLUMN "district" TEXT;

-- 客戶：身分證、地址、保證人
ALTER TABLE "Client" ADD COLUMN "idNo" TEXT;
ALTER TABLE "Client" ADD COLUMN "address" TEXT;
ALTER TABLE "Client" ADD COLUMN "city" TEXT;
ALTER TABLE "Client" ADD COLUMN "district" TEXT;
ALTER TABLE "Client" ADD COLUMN "guarantorName" TEXT;
ALTER TABLE "Client" ADD COLUMN "guarantorPhone" TEXT;
ALTER TABLE "Client" ADD COLUMN "guarantorIdNo" TEXT;

-- 追蹤／洽談紀錄：可掛在物件、帶看上
ALTER TABLE "FollowUp" ADD COLUMN "storeId" TEXT;
UPDATE "FollowUp" f SET "storeId" = c."storeId" FROM "Client" c WHERE c."id" = f."clientId";
DELETE FROM "FollowUp" WHERE "storeId" IS NULL;
ALTER TABLE "FollowUp" ALTER COLUMN "storeId" SET NOT NULL;
ALTER TABLE "FollowUp" ALTER COLUMN "clientId" DROP NOT NULL;
ALTER TABLE "FollowUp" ADD COLUMN "listingId" TEXT;
ALTER TABLE "FollowUp" ADD COLUMN "showingId" TEXT;
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_listingId_fkey" FOREIGN KEY ("listingId") REFERENCES "Listing"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FollowUp" ADD CONSTRAINT "FollowUp_showingId_fkey" FOREIGN KEY ("showingId") REFERENCES "Showing"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "FollowUp_clientId_idx" ON "FollowUp"("clientId");
CREATE INDEX "FollowUp_listingId_idx" ON "FollowUp"("listingId");
CREATE INDEX "FollowUp_storeId_createdAt_idx" ON "FollowUp"("storeId", "createdAt");

-- 簡訊紀錄
CREATE TABLE "SmsLog" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "userId" TEXT,
    "kind" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "msgId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SmsLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "SmsLog_storeId_createdAt_idx" ON "SmsLog"("storeId", "createdAt");
