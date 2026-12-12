CREATE TABLE "WayForPayCapture" (
  "orderReference" TEXT PRIMARY KEY,
  "signedAmount" TEXT NOT NULL,
  "currency" TEXT NOT NULL,
  "providerStatus" TEXT NOT NULL,
  "reconciliationState" TEXT NOT NULL DEFAULT 'NEEDS_RECONCILIATION',
  "checkoutId" TEXT,
  "paymentLogId" TEXT,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "WayForPayCapture_reconciliationState_check" CHECK ("reconciliationState" IN ('NEEDS_RECONCILIATION', 'FULFILLED'))
);
CREATE INDEX "WayForPayCapture_reconciliationState_receivedAt_idx" ON "WayForPayCapture" ("reconciliationState", "receivedAt");
