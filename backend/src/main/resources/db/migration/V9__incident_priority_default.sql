UPDATE "Incident"
SET "priority" = 'MEDIUM'::"Priority"
WHERE "priority" IS NULL;

ALTER TABLE "Incident"
    ALTER COLUMN "priority" SET DEFAULT 'MEDIUM'::"Priority",
    ALTER COLUMN "priority" SET NOT NULL;
