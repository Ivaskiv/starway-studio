-- Additive only: a new table, no change to existing data.
CREATE TABLE "AppFeedback" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "category" TEXT NOT NULL,
    "text" TEXT,
    "screen" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MINI_APP',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "dedupeKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AppFeedback_pkey" PRIMARY KEY ("id"),

    CONSTRAINT "AppFeedback_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AppFeedback_userId_dedupeKey_key"
    ON "AppFeedback"("userId", "dedupeKey");

CREATE INDEX "AppFeedback_status_createdAt_idx"
    ON "AppFeedback"("status", "createdAt");

CREATE INDEX "AppFeedback_userId_createdAt_idx"
    ON "AppFeedback"("userId", "createdAt");
