ALTER TABLE "AbTestAttempt"
DROP CONSTRAINT "AbTestAttempt_status_check",
ADD CONSTRAINT "AbTestAttempt_status_check"
CHECK (
    (
        "status" IN ('DRAFT', 'CANCELLED')
        AND "completedAt" IS NULL
        AND "result" IS NULL
    )
    OR
    (
        "status" = 'COMPLETED'
        AND "completedAt" IS NOT NULL
        AND "result" IS NOT NULL
    )
);
