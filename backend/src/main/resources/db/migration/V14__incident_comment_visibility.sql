ALTER TABLE "IncidentComment"
    ADD COLUMN "visibility" VARCHAR(32) NOT NULL DEFAULT 'INTERNAL',
    ADD CONSTRAINT "ck_IncidentComment_visibility" CHECK ("visibility" IN ('INTERNAL'));
