ALTER TABLE "StrategyGoal" ADD COLUMN "createRequestId" TEXT;
CREATE UNIQUE INDEX "StrategyGoal_createRequestId_key" ON "StrategyGoal"("createRequestId");
