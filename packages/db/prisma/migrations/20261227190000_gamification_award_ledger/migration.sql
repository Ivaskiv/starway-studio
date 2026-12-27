-- Additive only: a new table, no change to existing data.
CREATE TABLE "GamificationAward" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "awardKey" TEXT NOT NULL,
    "xp" INTEGER NOT NULL DEFAULT 0,
    "bitMind" INTEGER NOT NULL DEFAULT 0,
    "neuroGems" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GamificationAward_pkey" PRIMARY KEY ("id"),

    CONSTRAINT "GamificationAward_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GamificationAward_userId_awardKey_key"
    ON "GamificationAward"("userId", "awardKey");

CREATE INDEX "GamificationAward_userId_createdAt_idx"
    ON "GamificationAward"("userId", "createdAt");
