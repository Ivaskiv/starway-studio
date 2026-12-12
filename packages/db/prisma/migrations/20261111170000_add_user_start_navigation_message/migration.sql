-- Durable USER /start navigation identity. This is intentionally separate
-- from business messages (payments, Zoom and lifecycle notifications).
ALTER TABLE "User"
  ADD COLUMN "telegramStartNavigationChatId" TEXT,
  ADD COLUMN "telegramStartNavigationMessageId" INTEGER,
  ADD COLUMN "telegramStartNavigationRevision" TEXT,
  ADD COLUMN "telegramStartNavigationLeaseId" TEXT,
  ADD COLUMN "telegramStartNavigationLeaseUntil" TIMESTAMP(3);
