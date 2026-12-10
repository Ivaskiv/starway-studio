-- Existing deadlines may already have been changed; leave their originals unknown.
ALTER TABLE "MicroTask" ADD COLUMN "originalDueAt" TIMESTAMP(3);

-- A deadline's original value, including an unknown NULL, cannot be rewritten.
CREATE FUNCTION "prevent_microtask_original_due_at_update"() RETURNS trigger AS $$
BEGIN
  IF NEW."originalDueAt" IS DISTINCT FROM OLD."originalDueAt" THEN
    RAISE EXCEPTION 'MicroTask originalDueAt is immutable';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "MicroTask_originalDueAt_immutable"
BEFORE UPDATE OF "originalDueAt" ON "MicroTask"
FOR EACH ROW EXECUTE FUNCTION "prevent_microtask_original_due_at_update"();
