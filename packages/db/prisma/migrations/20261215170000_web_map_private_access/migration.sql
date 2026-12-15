BEGIN;

DROP POLICY IF EXISTS "temporary_allow_all_AnnualStrategyMap" ON "public"."AnnualStrategyMap";
DROP POLICY IF EXISTS "temporary_allow_all_StrategyGoal" ON "public"."StrategyGoal";
DROP POLICY IF EXISTS "temporary_allow_all_MonthlyStrategyReview" ON "public"."MonthlyStrategyReview";
DROP POLICY IF EXISTS "temporary_allow_all_VisionStatement" ON "public"."VisionStatement";

REVOKE ALL PRIVILEGES ON TABLE "public"."AnnualStrategyMap", "public"."StrategyGoal", "public"."MonthlyStrategyReview", "public"."VisionStatement" FROM PUBLIC, anon, authenticated;

COMMIT;
