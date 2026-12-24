CREATE TABLE "AbTestAttempt" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "questions" JSONB NOT NULL,
    "answers" JSONB NOT NULL,
    "result" JSONB,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AbTestAttempt_pkey"
        PRIMARY KEY ("id"),

    CONSTRAINT "AbTestAttempt_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id")
        ON DELETE CASCADE ON UPDATE CASCADE,

    CONSTRAINT "AbTestAttempt_status_check"
        CHECK (
            (
                "status" = 'DRAFT'
                AND "completedAt" IS NULL
                AND "result" IS NULL
            )
            OR
            (
                "status" = 'COMPLETED'
                AND "completedAt" IS NOT NULL
                AND "result" IS NOT NULL
            )
        ),

    CONSTRAINT "AbTestAttempt_revision_check"
        CHECK ("revision" >= 0)
);

CREATE INDEX "AbTestAttempt_userId_completedAt_idx"
    ON "AbTestAttempt" ("userId", "completedAt");

CREATE INDEX "AbTestAttempt_userId_status_idx"
    ON "AbTestAttempt" ("userId", "status");

CREATE UNIQUE INDEX "AbTestAttempt_one_active_draft"
    ON "AbTestAttempt" ("userId")
    WHERE "status" = 'DRAFT';

ALTER TABLE "AbTestAttempt" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "AbTestAttempt"
    FROM PUBLIC, anon, authenticated;
