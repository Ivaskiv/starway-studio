-- Durable identity of the payment that consumed a user's one-time upgrade.
CREATE TABLE "FocusAiUpgradeCredit" (
  "userId" TEXT NOT NULL,
  "orderReference" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FocusAiUpgradeCredit_pkey" PRIMARY KEY ("userId")
);

CREATE UNIQUE INDEX "FocusAiUpgradeCredit_orderReference_key"
  ON "FocusAiUpgradeCredit"("orderReference");
