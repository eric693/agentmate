-- SOP：新進員工報到清單、帶看／簽約點交檢核
ALTER TABLE "User" ADD COLUMN "onboarding" JSONB;
ALTER TABLE "Showing" ADD COLUMN "sop" JSONB;
ALTER TABLE "Deal" ADD COLUMN "sop" JSONB;
