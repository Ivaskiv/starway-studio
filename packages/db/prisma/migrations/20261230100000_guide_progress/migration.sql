CREATE TYPE "GuideProgressState" AS ENUM ('OFFERED', 'OPEN', 'DISMISSED', 'DONE');

CREATE TABLE "GuideProgress" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "excursion" TEXT NOT NULL,
    "state" "GuideProgressState" NOT NULL DEFAULT 'OFFERED',
    "step" INTEGER NOT NULL DEFAULT 0,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GuideProgress_pkey" PRIMARY KEY ("id"),

    CONSTRAINT "GuideProgress_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "GuideProgress_userId_excursion_key"
    ON "GuideProgress"("userId", "excursion");

CREATE INDEX "GuideProgress_userId_idx"
    ON "GuideProgress"("userId");
