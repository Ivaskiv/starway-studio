CREATE TYPE "ZoomRescheduleConfirmationState" AS ENUM ('PENDING', 'CONSUMED', 'CANCELLED');

CREATE TABLE "ZoomRescheduleConfirmation" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "occurrenceId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "expertId" TEXT NOT NULL,
    "actorScopeHash" TEXT NOT NULL,
    "botScope" TEXT NOT NULL,
    "proposedScheduledAt" TIMESTAMP(3) NOT NULL,
    "expectedSnapshotHash" TEXT NOT NULL,
    "state" "ZoomRescheduleConfirmationState" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ZoomRescheduleConfirmation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ZoomRescheduleConfirmation_tokenHash_key" ON "ZoomRescheduleConfirmation"("tokenHash");
CREATE UNIQUE INDEX "ZoomRescheduleConfirmation_occurrenceId_key" ON "ZoomRescheduleConfirmation"("occurrenceId");
CREATE INDEX "ZoomRescheduleConfirmation_sessionId_idx" ON "ZoomRescheduleConfirmation"("sessionId");
CREATE INDEX "ZoomRescheduleConfirmation_expertId_idx" ON "ZoomRescheduleConfirmation"("expertId");

ALTER TABLE "ZoomRescheduleConfirmation" ADD CONSTRAINT "ZoomRescheduleConfirmation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ZoomSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ZoomRescheduleConfirmation" ADD CONSTRAINT "ZoomRescheduleConfirmation_expertId_fkey" FOREIGN KEY ("expertId") REFERENCES "Expert"("id") ON DELETE CASCADE ON UPDATE CASCADE;
